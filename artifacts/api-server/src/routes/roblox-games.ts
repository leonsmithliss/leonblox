import { Router, type IRouter } from "express";

const router: IRouter = Router();

const CREATOR_ID = 1512057012;
const STUDIO_GROUP_ID = 173769384;
const CACHE_TTL_MS = 10 * 60 * 1000;
const FEATURED_GAME_ORDER = [
  118197057048989, // Blend The Ragdoll
  97616998596808, // Clean The School Cafeteria
  132710196490511, // Wash Cars
  81170019381237, // +1 Speed Needoh Escape
];

interface CatalogGame {
  id: number;
  name: string;
  description?: string | null;
  created: string;
  updated?: string;
  placeVisits?: number;
  rootPlace?: { id?: number };
  creator?: { type?: string };
}

interface GameDetails {
  id: number;
  name?: string;
  description?: string | null;
  playing?: number;
  visits?: number;
  maxPlayers?: number;
  favoritedCount?: number;
  genre?: string;
  genre_l1?: string;
  genre_l2?: string;
  rootPlaceId?: number;
}

interface PromoGameLookup {
  placeId: number;
  name: string;
  icon: string | null;
}

interface RobloxGame {
  id: number;
  rootPlaceId: number;
  name: string;
  description: string;
  created: string;
  updated: string | null;
  visits: number;
  playing: number;
  maxPlayers: number | null;
  favorites: number;
  genre: string | null;
  subgenre: string | null;
  icon: string | null;
  creatorType: "User" | "Group";
}

interface RobloxPortfolio {
  games: RobloxGame[];
  creatorId: number;
  groupId: number;
  groupName: string;
  groupMemberCount: number | null;
  updatedAt: string;
}

let cache: RobloxPortfolio | null = null;
let cacheExpiresAt = 0;
const promoGameCache = new Map<number, { value: PromoGameLookup; expiresAt: number }>();

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    headers: { "User-Agent": "LeonBloxWebsite/1.0" },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    throw new Error(`Roblox API returned ${response.status}`);
  }
  return (await response.json()) as T;
}

function cleanDisplayName(name: string): string {
  return name
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/\[\s*\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

router.get("/roblox-games/lookup/:placeId", async (req, res): Promise<void> => {
  const rawPlaceId = Array.isArray(req.params.placeId)
    ? req.params.placeId[0]
    : req.params.placeId;
  if (!/^\d{1,16}$/.test(rawPlaceId)) {
    res.status(400).json({ error: "Invalid Roblox place ID" });
    return;
  }

  const placeId = Number(rawPlaceId);
  if (!Number.isSafeInteger(placeId) || placeId < 1) {
    res.status(400).json({ error: "Invalid Roblox place ID" });
    return;
  }

  const cached = promoGameCache.get(placeId);
  if (cached && cached.expiresAt > Date.now()) {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(cached.value);
    return;
  }

  try {
    const placeResponse = await fetch(
      `https://apis.roblox.com/universes/v1/places/${placeId}/universe`,
      {
        headers: { "User-Agent": "LeonBloxWebsite/1.0" },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (placeResponse.status === 400 || placeResponse.status === 404) {
      res.status(404).json({ error: "Roblox game not found" });
      return;
    }
    if (!placeResponse.ok) {
      throw new Error(`Roblox place lookup returned ${placeResponse.status}`);
    }

    const placeData = (await placeResponse.json()) as { universeId?: number };
    const universeId = placeData.universeId;
    if (!Number.isSafeInteger(universeId) || !universeId || universeId < 1) {
      res.status(404).json({ error: "Roblox game not found" });
      return;
    }

    const [detailsResult, thumbnailResult] = await Promise.allSettled([
      fetchJson<{ data?: GameDetails[] }>(
        `https://games.roblox.com/v1/games?universeIds=${universeId}`,
        AbortSignal.timeout(10_000),
      ),
      fetchJson<{
        data?: Array<{ targetId: number; imageUrl?: string; state?: string }>;
      }>(
        `https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=512x512&format=Png&isCircular=false`,
        AbortSignal.timeout(10_000),
      ),
    ]);

    if (detailsResult.status === "rejected") throw detailsResult.reason;
    const game = (detailsResult.value.data ?? []).find(
      (item) => item.rootPlaceId === placeId,
    ) ?? detailsResult.value.data?.[0];
    if (!game?.name) {
      res.status(404).json({ error: "Roblox game not found" });
      return;
    }

    const icon =
      thumbnailResult.status === "fulfilled"
        ? thumbnailResult.value.data?.find(
            (item) => item.targetId === universeId && item.state === "Completed",
          )?.imageUrl ?? null
        : null;
    const result: PromoGameLookup = {
      placeId,
      name: cleanDisplayName(game.name) || game.name,
      icon,
    };

    if (promoGameCache.size >= 500) {
      const oldestPlaceId = promoGameCache.keys().next().value;
      if (oldestPlaceId !== undefined) promoGameCache.delete(oldestPlaceId);
    }
    promoGameCache.set(placeId, {
      value: result,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(result);
  } catch (error) {
    req.log.error({ err: error, placeId }, "Failed to look up a Roblox game for promo");
    res.status(502).json({ error: "Could not look up Roblox game right now" });
  }
});

async function fetchCatalogGames(url: string): Promise<CatalogGame[]> {
  const games: CatalogGame[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < 10; page += 1) {
    const pageUrl = new URL(url);
    if (cursor) pageUrl.searchParams.set("cursor", cursor);

    const result = await fetchJson<{
      data?: CatalogGame[];
      nextPageCursor?: string | null;
    }>(pageUrl.toString());
    games.push(...(result.data ?? []));
    cursor = result.nextPageCursor ?? undefined;
    if (!cursor) break;
  }

  return games;
}

async function buildPortfolio(): Promise<RobloxPortfolio> {
  const [userGamesResult, groupGamesResult] = await Promise.allSettled([
    fetchCatalogGames(
      `https://games.roblox.com/v2/users/${CREATOR_ID}/games?accessFilter=Public&sortOrder=Asc&limit=50`,
    ),
    fetchCatalogGames(
      `https://games.roblox.com/v2/groups/${STUDIO_GROUP_ID}/games?accessFilter=Public&sortOrder=Asc&limit=50`,
    ),
  ]);

  const catalogGames = [
    ...(userGamesResult.status === "fulfilled" ? userGamesResult.value : []),
    ...(groupGamesResult.status === "fulfilled" ? groupGamesResult.value : []),
  ];

  if (catalogGames.length === 0) {
    const reason =
      userGamesResult.status === "rejected"
        ? userGamesResult.reason
        : groupGamesResult.status === "rejected"
          ? groupGamesResult.reason
          : "No public Roblox experiences were returned";
    throw reason instanceof Error ? reason : new Error(String(reason));
  }

  const uniqueGames = Array.from(
    new Map(catalogGames.map((game) => [game.id, game])).values(),
  ).filter((game) => FEATURED_GAME_ORDER.includes(game.rootPlace?.id ?? 0));
  if (uniqueGames.length === 0) {
    throw new Error("None of the selected public Roblox experiences were returned");
  }
  const ids = uniqueGames.map((game) => game.id);

  const [detailsResult, thumbnailsResult, groupResult] = await Promise.allSettled([
    fetchJson<{ data?: GameDetails[] }>(
      `https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`,
    ),
    fetchJson<{
      data?: Array<{ targetId: number; imageUrl?: string; state?: string }>;
    }>(
      `https://thumbnails.roblox.com/v1/games/icons?universeIds=${ids.join(",")}&size=512x512&format=Png&isCircular=false`,
    ),
    fetchJson<{ id?: number; name?: string; memberCount?: number }>(
      `https://groups.roblox.com/v1/groups/${STUDIO_GROUP_ID}`,
    ),
  ]);

  const detailById = new Map(
    detailsResult.status === "fulfilled"
      ? (detailsResult.value.data ?? []).map((detail) => [detail.id, detail])
      : [],
  );
  const iconById = new Map(
    thumbnailsResult.status === "fulfilled"
      ? (thumbnailsResult.value.data ?? [])
          .filter((thumbnail) => thumbnail.state === "Completed" && thumbnail.imageUrl)
          .map((thumbnail) => [thumbnail.targetId, thumbnail.imageUrl as string])
      : [],
  );
  const group = groupResult.status === "fulfilled" ? groupResult.value : null;

  const games = uniqueGames
    .map((game): RobloxGame => {
      const details = detailById.get(game.id);
      return {
        id: game.id,
        rootPlaceId: game.rootPlace?.id ?? details?.rootPlaceId ?? game.id,
        name: game.name || "Untitled Experience",
        description: details?.description?.trim() || game.description?.trim() || "",
        created: game.created,
        updated: game.updated ?? null,
        visits: details?.visits ?? game.placeVisits ?? 0,
        playing: details?.playing ?? 0,
        maxPlayers: details?.maxPlayers ?? null,
        favorites: details?.favoritedCount ?? 0,
        genre: details?.genre_l1 || details?.genre || null,
        subgenre: details?.genre_l2 || null,
        icon: iconById.get(game.id) ?? null,
        creatorType: game.creator?.type === "Group" ? "Group" : "User",
      };
    })
    .sort(
      (a, b) =>
        FEATURED_GAME_ORDER.indexOf(a.rootPlaceId) -
        FEATURED_GAME_ORDER.indexOf(b.rootPlaceId),
    );

  return {
    games,
    creatorId: CREATOR_ID,
    groupId: STUDIO_GROUP_ID,
    groupName: group?.name ?? "LeonBloxStudios",
    groupMemberCount: group?.memberCount ?? null,
    updatedAt: new Date().toISOString(),
  };
}

router.get("/roblox-games", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (cache && Date.now() < cacheExpiresAt) {
    res.json(cache);
    return;
  }

  try {
    cache = await buildPortfolio();
    cacheExpiresAt = Date.now() + CACHE_TTL_MS;
    res.json(cache);
  } catch (error) {
    req.log.error({ err: error }, "Failed to fetch Roblox games");
    res.status(502).json({ error: "Could not load public Roblox games right now" });
  }
});

export default router;

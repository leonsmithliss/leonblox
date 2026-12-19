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
  placeId: number | null;
  name: string;
  icon: string | null;
  previewImage?: string | null;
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
const promoShareCache = new Map<string, { value: PromoGameLookup; expiresAt: number }>();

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

function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,
    (entity, token: string) => {
      const normalized = token.toLowerCase();
      if (normalized === "amp") return "&";
      if (normalized === "quot") return '"';
      if (normalized === "apos") return "'";
      if (normalized === "lt") return "<";
      if (normalized === "gt") return ">";
      if (normalized === "nbsp") return "\u00a0";

      try {
        const codePoint = normalized.startsWith("#x")
          ? Number.parseInt(normalized.slice(2), 16)
          : Number.parseInt(normalized.slice(1), 10);
        return Number.isInteger(codePoint) ? String.fromCodePoint(codePoint) : entity;
      } catch {
        return entity;
      }
    },
  );
}

function readHtmlAttribute(tag: string, attribute: string): string | null {
  const pattern = new RegExp(
    `\\b${attribute}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  );
  const match = tag.match(pattern);
  const value = match?.[1] ?? match?.[2] ?? match?.[3];
  return value === undefined ? null : decodeHtmlEntities(value);
}

function readOpenGraphValue(html: string, property: string): string | null {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const key = readHtmlAttribute(tag, "property") ?? readHtmlAttribute(tag, "name");
    if (key?.toLowerCase() === property.toLowerCase()) {
      return readHtmlAttribute(tag, "content");
    }
  }
  return null;
}

function isAllowedRobloxPageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "ro.blox.com" || host === "roblox.com" || host.endsWith(".roblox.com");
}

async function fetchPublicRobloxHtml(startUrl: string, signal: AbortSignal): Promise<string> {
  let currentUrl = new URL(startUrl);

  for (let redirectCount = 0; redirectCount <= 5; redirectCount += 1) {
    if (currentUrl.protocol !== "https:" || !isAllowedRobloxPageHost(currentUrl.hostname)) {
      throw new Error("Roblox share link redirected outside the allowed domains");
    }

    const response = await fetch(currentUrl, {
      redirect: "manual",
      signal,
      headers: {
        "User-Agent": "LeonBloxWebsite/1.0",
        Accept: "text/html",
      },
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location || redirectCount === 5) {
        throw new Error("Roblox share link has too many redirects");
      }
      currentUrl = new URL(location, currentUrl);
      continue;
    }

    if (!response.ok) {
      throw new Error(`Roblox share page returned ${response.status}`);
    }
    if (!(response.headers.get("content-type") ?? "").includes("text/html")) {
      throw new Error("Roblox share page did not return HTML");
    }

    return (await response.text()).slice(0, 1_500_000);
  }

  throw new Error("Roblox share link has too many redirects");
}

function getPublicRobloxImageUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      (url.hostname === "rbxcdn.com" || url.hostname.endsWith(".rbxcdn.com"))
    ) {
      return url.toString();
    }
  } catch {
    // Ignore malformed image metadata.
  }
  return null;
}

async function lookupPublicSharePage(
  cacheKey: string,
  pageUrl: string,
): Promise<PromoGameLookup | null> {
  const cached = promoShareCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const html = await fetchPublicRobloxHtml(pageUrl, AbortSignal.timeout(5_000));
  const rawName =
    readOpenGraphValue(html, "og:title") ??
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ??
    null;
  const name = rawName
    ? cleanDisplayName(decodeHtmlEntities(rawName).replace(/\s*[-|]\s*Roblox$/i, ""))
    : "";
  if (!name || /^(roblox|share links|join roblox|games)$/i.test(name)) return null;

  const result: PromoGameLookup = {
    placeId: null,
    name,
    icon: null,
    previewImage: getPublicRobloxImageUrl(readOpenGraphValue(html, "og:image")),
  };

  if (promoShareCache.size >= 500) {
    const oldestKey = promoShareCache.keys().next().value;
    if (oldestKey !== undefined) promoShareCache.delete(oldestKey);
  }
  promoShareCache.set(cacheKey, {
    value: result,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
  return result;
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

router.get("/roblox-games/lookup-share/:code", async (req, res): Promise<void> => {
  const code = Array.isArray(req.params.code) ? req.params.code[0] : req.params.code;
  if (!/^[a-f\d]{32}$/i.test(code)) {
    res.status(400).json({ error: "Invalid Roblox share code" });
    return;
  }

  try {
    const game = await lookupPublicSharePage(
      `share:${code.toLowerCase()}`,
      `https://www.roblox.com/share?code=${encodeURIComponent(code)}&type=ExperienceDetails`,
    );
    if (!game) {
      res.status(404).json({ error: "Roblox game not found" });
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(game);
  } catch (error) {
    req.log.warn({ err: error }, "Could not resolve public Roblox share-link metadata");
    res.status(502).json({ error: "Could not look up Roblox share link" });
  }
});

router.get("/roblox-games/lookup-short/:shortCode", async (req, res): Promise<void> => {
  const shortCode = Array.isArray(req.params.shortCode)
    ? req.params.shortCode[0]
    : req.params.shortCode;
  if (!/^[A-Za-z0-9_-]{2,64}$/.test(shortCode)) {
    res.status(400).json({ error: "Invalid Roblox short-link code" });
    return;
  }

  try {
    const game = await lookupPublicSharePage(
      `short:${shortCode}`,
      `https://ro.blox.com/${encodeURIComponent(shortCode)}`,
    );
    if (!game) {
      res.status(404).json({ error: "Roblox game not found" });
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(game);
  } catch (error) {
    req.log.warn({ err: error }, "Could not resolve public Roblox short-link metadata");
    res.status(502).json({ error: "Could not look up Roblox short link" });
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

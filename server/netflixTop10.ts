export interface NetflixTudumEntry {
  category: "영화" | "OTT 시리즈";
  rank: number;
  rawTitle: string;
  searchQueries: string[];
  weeksInTop10: number;
  posterUrl?: string;
  sourceUrl: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function buildSearchQueries(rawTitle: string): string[] {
  const queries: string[] = [];
  const add = (q: string) => {
    const clean = q.trim();
    if (clean && !queries.includes(clean)) queries.push(clean);
  };

  // Strip common Netflix Tudum season/series suffixes first so TMDB matches the base series/film
  const stripped = rawTitle
    .replace(/:\s*(Limited Series|Season\s*\d+|Season\d+|Part\s*\d+|Volume\s*\d+|Book\s*\d+|202\d)\s*$/i, "")
    .replace(/\s+(Limited Series|Season\s*\d+|Season\d+)\s*$/i, "")
    .trim();

  if (stripped && stripped !== rawTitle) add(stripped);
  add(rawTitle);

  // Fallback to prefix before colon only if full/season-stripped title fails
  const beforeColon = stripped.includes(":") ? stripped.split(":")[0].trim() : "";
  if (beforeColon && beforeColon.length >= 3) add(beforeColon);

  return queries;
}

async function fetchTudumPage(
  url: string,
  category: "영화" | "OTT 시리즈"
): Promise<NetflixTudumEntry[]> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const trMatches = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].slice(1, 11);

    const results: NetflixTudumEntry[] = [];
    for (const m of trMatches) {
      const rowHtml = m[1];
      const rankStr = rowHtml.match(/<span[^>]*class="[^"]*rank[^"]*"[^>]*>(\d+)<\/span>/i)?.[1];
      const btnTitle = rowHtml.match(/<button[^>]*>([\s\S]*?)<\/button>/i)?.[1];
      const weeksStr = rowHtml.match(/data-uia="top10-table-row-weeks"[^>]*>(\d+)/i)?.[1];
      const imgSrc = rowHtml.match(/<img[^>]*src="([^"]+)"/i)?.[1];

      const rank = Number(rankStr);
      const rawTitle = btnTitle ? decodeHtmlEntities(btnTitle.replace(/<[^>]+>/g, " ")) : "";
      if (!Number.isFinite(rank) || rank < 1 || rank > 10 || !rawTitle) continue;

      results.push({
        category,
        rank,
        rawTitle,
        searchQueries: buildSearchQueries(rawTitle),
        weeksInTop10: Math.max(1, Number(weeksStr) || 1),
        posterUrl: imgSrc ? decodeHtmlEntities(imgSrc) : undefined,
        sourceUrl: url,
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchNetflixKoreaTop10(): Promise<NetflixTudumEntry[]> {
  const [movies, tvShows] = await Promise.all([
    fetchTudumPage("https://www.netflix.com/tudum/top10/south-korea", "영화"),
    fetchTudumPage("https://www.netflix.com/tudum/top10/south-korea/tv", "OTT 시리즈"),
  ]);
  return [...tvShows, ...movies];
}

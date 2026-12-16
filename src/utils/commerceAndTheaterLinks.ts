import type { MediaItem, PlatformName } from "../types/media";

export interface AffiliateOrChannelLink {
  id: string;
  category: "book" | "goods" | "ost" | "ott" | "ticket";
  label: string;
  sublabel: string;
  href: string;
  tag?: string;
}

export interface TheaterBrandBooking {
  id: "cgv" | "lotte" | "megabox" | "naver";
  name: string;
  tagline: string;
  href: string;
  accentColor: string;
}

const COUPANG_PARTNERS_TAG = (
  import.meta.env.VITE_COUPANG_PARTNERS_TAG as string | undefined
)?.trim();
const ALADIN_TTB_PARTNER = (
  import.meta.env.VITE_ALADIN_PARTNER_ID as string | undefined
)?.trim();

const OTT_BASE_URLS: Partial<Record<PlatformName, { label: string; url: (q: string) => string }>> = {
  Netflix: {
    label: "Netflix에서 검색",
    url: (q) => `https://www.netflix.com/search?q=${encodeURIComponent(q)}`,
  },
  TVING: {
    label: "TVING에서 보기",
    url: (q) => `https://www.tving.com/search?keyword=${encodeURIComponent(q)}`,
  },
  Wavve: {
    label: "Wavve에서 보기",
    url: (q) => `https://www.wavve.com/search?searchWord=${encodeURIComponent(q)}`,
  },
  "Disney+": {
    label: "Disney+ 검색",
    url: (q) => `https://www.disneyplus.com/ko-kr/search?q=${encodeURIComponent(q)}`,
  },
  "Coupang Play": {
    label: "쿠팡플레이 검색",
    url: (q) => `https://www.coupangplay.com/search?q=${encodeURIComponent(q)}`,
  },
};

export function buildCommerceAndMediaLinks(item: MediaItem): {
  commerceLinks: AffiliateOrChannelLink[];
  watchLinks: AffiliateOrChannelLink[];
} {
  const cleanTitle = item.title.replace(/\(.*?\)/g, "").trim() || item.title;
  const bookQuery = `${cleanTitle} 원작 각본집`;
  const goodsQuery = `${cleanTitle} 블루레이 굿즈 포토북`;
  const ostQuery = `${cleanTitle} OST`;

  const kyoboUrl = `https://search.kyobobook.co.kr/search?keyword=${encodeURIComponent(bookQuery)}`;
  const aladinBase = `https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=All&SearchWord=${encodeURIComponent(cleanTitle)}`;
  const aladinUrl = ALADIN_TTB_PARTNER
    ? `${aladinBase}&partner=${encodeURIComponent(ALADIN_TTB_PARTNER)}`
    : aladinBase;

  const coupangBase = `https://www.coupang.com/np/search?component=&q=${encodeURIComponent(goodsQuery)}`;
  const coupangUrl = COUPANG_PARTNERS_TAG
    ? `${coupangBase}&lptag=${encodeURIComponent(COUPANG_PARTNERS_TAG)}`
    : coupangBase;

  const youtubeMusicUrl = `https://music.youtube.com/search?q=${encodeURIComponent(ostQuery)}`;

  const commerceLinks: AffiliateOrChannelLink[] = [
    {
      id: "kyobo-book",
      category: "book",
      label: "원작 도서 · 각본집 · 아트북",
      sublabel: "교보문고 관련 서적 검색",
      href: kyoboUrl,
      tag: "도서",
    },
    {
      id: "aladin-media",
      category: "goods",
      label: "블루레이 · DVD · 한정판 굿즈",
      sublabel: "알라딘 소장판 및 스페셜 에디션",
      href: aladinUrl,
      tag: "소장판",
    },
    {
      id: "coupang-goods",
      category: "goods",
      label: "포토북 · 굿즈 · 홈시네마",
      sublabel: "쿠팡 관련 상품 바로보기",
      href: coupangUrl,
      tag: "파트너스",
    },
    {
      id: "ost-music",
      category: "ost",
      label: "공식 OST · 사운드트랙 감상",
      sublabel: "YouTube Music 오리지널 스코어",
      href: youtubeMusicUrl,
      tag: "OST",
    },
  ];

  const watchLinks: AffiliateOrChannelLink[] = [];
  for (const platform of item.platforms) {
    const config = OTT_BASE_URLS[platform];
    if (config) {
      watchLinks.push({
        id: `ott-${platform}`,
        category: "ott",
        label: config.label,
        sublabel: `${platform} 공식 스트리밍 검색`,
        href: config.url(cleanTitle),
        tag: platform,
      });
    }
  }

  return { commerceLinks, watchLinks };
}

export function buildTheaterBookingLinks(movieTitle: string): TheaterBrandBooking[] {
  const cleanTitle = movieTitle.replace(/\(.*?\)/g, "").trim() || movieTitle;
  return [
    {
      id: "cgv",
      name: "CGV",
      tagline: "상영시간표 · 예매",
      href: `https://www.cgv.co.kr/search/?query=${encodeURIComponent(cleanTitle)}`,
      accentColor: "#FB4357",
    },
    {
      id: "lotte",
      name: "롯데시네마",
      tagline: "예매 · 지점 찾기",
      href: `https://www.lottecinema.co.kr/NLCHS/Movie/Search?searchText=${encodeURIComponent(cleanTitle)}`,
      accentColor: "#E11D48",
    },
    {
      id: "megabox",
      name: "메가박스",
      tagline: "돌비 · 상영관 예매",
      href: `https://www.megabox.co.kr/movie?searchText=${encodeURIComponent(cleanTitle)}`,
      accentColor: "#818CF8",
    },
    {
      id: "naver",
      name: "네이버 예매",
      tagline: "주변 상영관 시간표 통합",
      href: `https://search.naver.com/search.naver?query=${encodeURIComponent(`${cleanTitle} 영화 상영시간표`)}`,
      accentColor: "#34D399",
    },
  ];
}

export function inferBookingLinkForTheater(
  theaterName: string,
  movieTitle: string
): { label: string; href: string } {
  const lower = theaterName.toLowerCase();
  const cleanTitle = movieTitle.replace(/\(.*?\)/g, "").trim() || movieTitle;
  if (lower.includes("cgv")) {
    return {
      label: "CGV 예매",
      href: `https://www.cgv.co.kr/search/?query=${encodeURIComponent(cleanTitle)}`,
    };
  }
  if (lower.includes("롯데") || lower.includes("lotte")) {
    return {
      label: "롯데시네마 예매",
      href: `https://www.lottecinema.co.kr/NLCHS/Movie/Search?searchText=${encodeURIComponent(cleanTitle)}`,
    };
  }
  if (lower.includes("메가박스") || lower.includes("megabox")) {
    return {
      label: "메가박스 예매",
      href: `https://www.megabox.co.kr/movie?searchText=${encodeURIComponent(cleanTitle)}`,
    };
  }
  return {
    label: "상영시간표 검색",
    href: `https://search.naver.com/search.naver?query=${encodeURIComponent(`${theaterName} ${cleanTitle} 상영시간표`)}`,
  };
}

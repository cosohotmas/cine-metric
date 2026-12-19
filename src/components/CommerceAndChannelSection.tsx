import React, { useMemo } from "react";
import {
  BookOpen,
  Disc3,
  ExternalLink,
  ShoppingBag,
  Tv,
} from "lucide-react";
import type { MediaItem } from "../types/media";
import {
  buildCommerceAndMediaLinks,
  type AffiliateOrChannelLink,
} from "../utils/commerceAndTheaterLinks";

interface CommerceAndChannelSectionProps {
  item: MediaItem;
  compact?: boolean;
}

function getCategoryIcon(category: AffiliateOrChannelLink["category"]) {
  switch (category) {
    case "book":
      return <BookOpen className="h-3.5 w-3.5 text-[#F5C068] shrink-0" />;
    case "ost":
      return <Disc3 className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" />;
    case "ott":
      return <Tv className="h-3.5 w-3.5 text-[#34D399] shrink-0" />;
    default:
      return <ShoppingBag className="h-3.5 w-3.5 text-[#F09472] shrink-0" />;
  }
}

export const CommerceAndChannelSection: React.FC<CommerceAndChannelSectionProps> = ({
  item,
  compact = false,
}) => {
  const { commerceLinks, watchLinks } = useMemo(
    () => buildCommerceAndMediaLinks(item),
    [item]
  );

  return (
    <div className="rounded-2xl border border-[#F09472]/25 bg-[#120F1B]/88 p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h4 className="flex items-center gap-2 text-xs font-semibold text-[#F5C0A9]">
            <BookOpen className="h-3.5 w-3.5 shrink-0" />
            원작 도서 · 공식 굿즈 · 감상 채널
          </h4>
          <p className="text-[11px] text-[#9AA6BD]">
            원작 소설·각본집·블루레이 소장판부터 OTT 공식 스트리밍까지 바로 이동합니다.
          </p>
        </div>
        <span className="text-[10px] text-[#9AA6BD]">제휴 · 공식 검색 링크</span>
      </div>

      {watchLinks.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[#34D399]">
            OTT 스트리밍 바로가기
          </div>
          <div
            className={`grid gap-2 ${
              compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
            }`}
          >
            {watchLinks.map((link, idx) => (
              <a
                key={link.id}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                style={{ "--stagger-idx": idx } as React.CSSProperties}
                className="cinema-stagger-item group min-h-[52px] flex items-center justify-between gap-2.5 rounded-xl border border-[#34D399]/30 bg-gradient-to-r from-[#34D399]/[0.09] to-[#38BDF8]/[0.04] px-3.5 py-2.5 hover:border-[#34D399]/70 hover:bg-[#34D399]/[0.14] active:scale-[0.98] transition-all"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {getCategoryIcon(link.category)}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {link.label}
                    </div>
                    <div className="text-[10px] text-[#9AA6BD] truncate">
                      {link.sublabel}
                    </div>
                  </div>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#9AA6BD] group-hover:text-[#34D399] transition-transform group-hover:translate-x-0.5" />
              </a>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-[#CBD5E1]">
          원작 도서 · 굿즈 · 사운드트랙
        </div>
        <div
          className={`grid gap-2.5 ${
            compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
          }`}
        >
          {commerceLinks.map((link, idx) => (
            <a
              key={link.id}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              style={{ "--stagger-idx": idx + watchLinks.length } as React.CSSProperties}
              className="cinema-stagger-item group min-h-[52px] flex items-center justify-between gap-2.5 rounded-xl border border-white/14 bg-gradient-to-r from-white/[0.05] to-[#F09472]/[0.04] px-3.5 py-2.5 hover:border-[#F09472]/65 hover:bg-white/[0.08] active:scale-[0.98] transition-all"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {getCategoryIcon(link.category)}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {link.label}
                  </div>
                  <div className="text-[10px] text-[#9AA6BD] truncate">
                    {link.sublabel}
                  </div>
                </div>
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#9AA6BD] group-hover:text-[#F5A88C] transition-transform group-hover:translate-x-0.5" />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
};

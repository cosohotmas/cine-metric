import React from "react";
import { RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  theme?: "studio" | "paper";
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg = error instanceof Error ? error.message : String(error || "알 수 없는 오류");
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown) {
    console.error("[CineMetric UI Boundary]", error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isStudio = this.props.theme !== "paper";
    return (
      <div
        className={`rounded-2xl border p-5 space-y-3 text-xs ${
          isStudio
            ? "border-[#E0647B]/40 bg-[#150E16] text-[#FAF3EE]"
            : "border-[#E5B8C2] bg-[#FFF8F9] text-[#2E2320]"
        }`}
      >
        <div className="font-display text-sm font-bold">
          {this.props.fallbackTitle || "화면을 표시하는 중 일시적인 오류가 발생했습니다."}
        </div>
        {this.state.errorMessage && (
          <p
            className={`font-mono-tabular text-[11px] break-all ${
              isStudio ? "text-[#F5A88C]" : "text-[#8F2F45]"
            }`}
          >
            {this.state.errorMessage}
          </p>
        )}
        <button
          type="button"
          onClick={() => this.setState({ hasError: false, errorMessage: "" })}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
            isStudio
              ? "bg-[#38BDF8] text-[#06121E]"
              : "bg-[#A13D54] text-white"
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          다시 불러오기
        </button>
      </div>
    );
  }
}

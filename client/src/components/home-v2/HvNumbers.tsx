import {
  Award,
  BookOpen,
  Globe,
  GraduationCap,
  Headphones,
  Mic,
  PenLine,
  type LucideIcon,
} from "lucide-react";
import { useV2Content } from "./useV2Content";
import { cn } from "@/lib/utils";
import { PillText, Reveal, formatCompact } from "./primitives";
import { usePillImages } from "./hooks";

export const ICON_ROW: LucideIcon[] = [
  BookOpen,
  Headphones,
  PenLine,
  Mic,
  GraduationCap,
  Globe,
  Award,
];

export function IconRow({ icons = ICON_ROW }: { icons?: LucideIcon[] }) {
  return (
    <div className="flex items-center justify-center gap-2" aria-hidden="true">
      {icons.map((Icon, i) => (
        <span
          key={i}
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-[4px] bg-brand-red text-white shadow-[0_2px_4px_rgba(31,31,31,0.1)]",
            i % 2 === 0
              ? "-translate-y-1.5 -rotate-6"
              : "translate-y-1.5 rotate-6"
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
      ))}
    </div>
  );
}

function Stat({
  value,
  suffix,
  label,
  first,
  className,
}: {
  value: string;
  suffix: string;
  label: string;
  first?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 sm:items-start lg:border-l lg:border-ink/20 lg:py-5 lg:pl-10",
        first && "lg:border-l-0 lg:pl-0",
        className
      )}
    >
      <div className="flex items-start text-[50px] sm:text-[60px] lg:text-[80px] font-semibold leading-none">
        {value}
        <span className="-mt-1 text-[35px] lg:text-[45px] leading-[0.7] text-brand-red">
          {suffix}
        </span>
      </div>
      <h3 className="text-lg">{label}</h3>
    </div>
  );
}

export default function HvNumbers() {
  const ss = useV2Content();
  const pills = usePillImages();

  const bandMatch = /^(\d+(?:\.\d+)?)(.*)$/.exec(ss.avgBandScore.trim());
  const bandValue = bandMatch ? parseFloat(bandMatch[1]) : 7;
  const bandSuffix = bandMatch?.[2] || "";

  return (
    <section className="py-20 lg:py-32">
      <div className="mx-auto flex max-w-[1270px] flex-col items-center gap-16 px-5 sm:px-8 lg:gap-24 lg:px-10">
        <Reveal className="flex max-w-[720px] flex-col items-center gap-8 text-center">
          <IconRow />
          <h2 className="text-[28px] sm:text-[32px] lg:text-4xl">
            <PillText
              text={ss.t("v2_numbers_title")}
              pills={pills}
              positions={["50% 22%"]}
            />
          </h2>
        </Reveal>

        <div className="grid w-full grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:gap-x-10">
          <Stat
            first
            value={formatCompact(ss.totalScorers)}
            suffix="+"
            label={ss.t("v2_numbers_label_scorers")}
          />
          <Stat
            value={bandValue.toFixed(1)}
            suffix={bandSuffix}
            label={ss.t("v2_numbers_label_band")}
          />
          <Stat
            // Third of three: centred on its own row while there are two columns.
            className="col-span-2 sm:col-span-1"
            value={String(ss.yearsExperience)}
            suffix="+"
            label={ss.t("v2_numbers_label_years")}
          />
        </div>
      </div>
    </section>
  );
}

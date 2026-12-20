import Image from "next/image";
import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const logoBadgeVariants = cva(
  "relative flex shrink-0 items-center justify-center rounded-xl transition-all duration-300",
  {
    variants: {
      size: {
        sm: "h-8 w-8",
        md: "h-10 w-10",
        lg: "h-14 w-14",
      },
      glow: {
        true: "drop-shadow-sm",
        false: "",
      },
    },
    defaultVariants: {
      size: "md",
      glow: true,
    },
  },
);

const imageSizes = {
  sm: 32,
  md: 40,
  lg: 56,
} as const;

const textVariants = cva("font-bold tracking-tight", {
  variants: {
    size: {
      sm: "text-lg",
      md: "text-xl",
      lg: "text-3xl",
    },
  },
  defaultVariants: {
    size: "md",
  },
});

export interface BrandLogoProps extends VariantProps<typeof logoBadgeVariants> {
  href?: string | null;
  showTagline?: boolean;
  className?: string;
}

export function BrandLogo({
  size = "md",
  glow = true,
  href = "/",
  showTagline = true,
  className,
}: BrandLogoProps) {
  const pixelSize = imageSizes[size ?? "md"];
  const content = (
    <div className={cn("inline-flex items-center gap-3 select-none group", className)}>
      <div className={logoBadgeVariants({ size, glow })}>
        <Image
          src="/kheleo-logo.png"
          alt=""
          aria-hidden="true"
          width={pixelSize}
          height={pixelSize}
          priority
          className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
        />
      </div>

      <div className="flex flex-col">
        <span className={cn(textVariants({ size }), "text-kheleo-silver-chrome")}>
          Khe<span className="text-primary font-black">LEO</span>
        </span>
        {showTagline && size !== "sm" && (
          <span className="hidden text-[9px] font-semibold uppercase tracking-[0.24em] sm:block text-kheleo-silver-muted">
            Potential. Unlocked.
          </span>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="inline-flex focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
      >
        {content}
      </Link>
    );
  }

  return content;
}

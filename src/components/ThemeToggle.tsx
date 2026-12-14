import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
    const { theme, setTheme } = useTheme();
    const isDark = theme === "dark";

    return (
        <button
            type="button"
            onClick={() => setTheme(isDark ? "light" : "dark")}
            className={`shrink-0 flex items-center gap-2 px-2.5 py-1.5 rounded-full transition-colors duration-300 border border-border/60 ${isDark
                    ? "bg-white/10 text-white hover:bg-white/20"
                    : "bg-black/[0.04] text-foreground hover:bg-black/[0.08]"
                }`}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
        >
            {isDark ? (
                <Sun size={16} aria-hidden />
            ) : (
                <Moon size={16} aria-hidden />
            )}
            <span className="hidden lg:inline text-sm font-medium">{isDark ? "Light" : "Dark"}</span>
        </button>
    );
}

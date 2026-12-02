"use client";

import { Globe, Check } from "lucide-react";
import {
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownTrigger,
} from "./ui/dropdown";
import { useLang } from "./lang-provider";
import { LANGUAGES } from "@/lib/i18n";

/**
 * Compact language picker for the site header. Shows native names so every
 * visitor understands their own language. Works in the desktop header as-is;
 * on mobile it is rendered inside the account row so it stays reachable.
 *
 * Shares the single language source of truth with <LangProvider> via useLang().
 */
export function LanguageSwitcher() {
  const { lang, setLang, t } = useLang();
  const current = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];
  const label = t("lang.label");

  return (
    <Dropdown>
      <DropdownTrigger
        className="focus-ring inline-flex h-8 items-center gap-1.5 rounded border border-line-strong bg-elevated px-2 text-xs font-medium text-secondary hover:text-primary"
        aria-label={label}
        title={label}
      >
        <Globe className="size-3.5" />
        <span className="hidden sm:inline">{current.native}</span>
      </DropdownTrigger>
      <DropdownContent align="end">
        <DropdownLabel>{label}</DropdownLabel>
        {LANGUAGES.map((l) => (
          <DropdownItem key={l.code} onSelect={() => setLang(l.code)}>
            <span className="flex w-full items-center justify-between gap-6">
              <span>{l.native}</span>
              {l.code === lang ? <Check className="size-3.5 text-accent" /> : null}
            </span>
          </DropdownItem>
        ))}
      </DropdownContent>
    </Dropdown>
  );
}
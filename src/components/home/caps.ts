/**
 * caps · v2 WP2 (SPEC-V2 §2.2: "+0.05em only on her all-caps strings"). True for a string she typed in capitals
 * ("PERSONAL PROJECT", "MAR 2025 - JUN 2025"): it has letters and none of them is lower-case. Her title-case strings
 * ("Mar 2026", "UX Research X UMD") are set without tracking. Presentation only: the string itself is never changed.
 */
export const isCaps = (s: string): boolean => /\p{Lu}/u.test(s) && !/\p{Ll}/u.test(s);

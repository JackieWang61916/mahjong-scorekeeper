// uni-h5 exports its action-sheet translator without TypeScript declarations.
declare module '@dcloudio/uni-h5' {
  export function useI18n(): { setLocale(locale: 'zh-Hans' | 'en'): void }
  export function hideActionSheet(): void
}

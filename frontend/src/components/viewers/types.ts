/** Props shared by viewers that may fall back to "open in another app". */
export interface ViewerProps {
  url: string;
  name: string;
  size: number;
  onError: (message: string) => void;
  onOpenExternally: () => void;
  onDownload: () => void;
  zoom?: number; // 1 = 100%
  canDownload?: boolean; // false for shared links without download permission
}

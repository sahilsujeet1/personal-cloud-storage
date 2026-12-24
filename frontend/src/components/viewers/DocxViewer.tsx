import React from 'react';
import { ViewerProps } from './types';
import { FallbackViewer } from './FallbackViewer';

/** Android/iOS: Word documents open in an installed app (Word, Google Docs, Files…). */
export const DocxViewer: React.FC<ViewerProps> = ({ name, size, onOpenExternally, onDownload, canDownload }) => (
  <FallbackViewer
    name={name}
    size={size}
    message="Word documents open in an app such as Word or Google Docs."
    onOpenExternally={onOpenExternally}
    onDownload={onDownload}
    canDownload={canDownload}
  />
);

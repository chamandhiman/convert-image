import { useState, useMemo } from 'react';
import { Check, Download, Layers, X, ExternalLink } from 'lucide-react';
import { formatFileSize } from '@/utils/formatFileSize';
import styles from './CompressResults.module.css';

/**
 * CompressResults
 *
 * Center-aligned completed images container matching the product mockup.
 * Displays:
 * 1. Green Success Alert (dismissible) with count and total compressed size.
 * 2. Bordered Completed Images Container with purple border, rounded corners,
 *    and clean light background.
 * 3. Container header with "Compressed Images (X)" on left and action buttons on right:
 *    - Download All (X)
 *    - Download All (ZIP)
 *    - Compress Another
 * 4. Center-aligned completed image cards side by side in a row with:
 *    - Uncropped image preview (object-fit: contain)
 *    - Green DONE badge at bottom-left of preview
 *    - Filename & compressed file size below
 *    - Hover download button
 */
export function CompressResults({
  queueItems = [],
  onDownloadSingle,
  onDownloadAll,
  onDownloadZip,
  onStartAgain,
}) {
  const [alertDismissed, setAlertDismissed] = useState(false);

  const completedItems = useMemo(
    () => queueItems.filter((item) => item.status === 'complete'),
    [queueItems],
  );

  const totalCompressedSize = useMemo(() => {
    return completedItems.reduce((sum, item) => {
      const s = item.result?.blob?.size ?? item.meta?.size ?? item.file?.size ?? 0;
      return sum + s;
    }, 0);
  }, [completedItems]);

  const totalCount = queueItems.length;
  const completedCount = completedItems.length;

  return (
    <div className={styles.resultsContainer} data-testid="compress-results-container">
      {/* 1. Green Success Alert */}
      {!alertDismissed && (
        <div className={styles.successAlert} role="status" data-testid="compress-success-alert">
          <div className={styles.alertContent}>
            <div className={styles.alertIconCircle}>
              <Check size={18} strokeWidth={2.5} />
            </div>
            <div className={styles.alertTextGroup}>
              <h4 className={styles.alertTitle}>All images compressed successfully!</h4>
              <p className={styles.alertMeta}>
                {completedCount} of {totalCount} images completed &bull; Total size:{' '}
                {formatFileSize(totalCompressedSize)}
              </p>
            </div>
          </div>
          <button
            type="button"
            className={styles.alertCloseBtn}
            onClick={() => setAlertDismissed(true)}
            aria-label="Dismiss alert"
            title="Dismiss notification"
            data-testid="compress-alert-close-btn"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* 2. Completed Images Bordered Container */}
      <div className={styles.borderedContainer} data-testid="completed-images-container">
        {/* Container Top Header */}
        <div className={styles.containerHeader}>
          <div className={styles.headerTitleWrap}>
            <Layers size={20} className={styles.layersIcon} />
            <h3 className={styles.containerTitle} data-testid="compress-container-title">
              Compressed Images ({completedCount})
            </h3>
          </div>

          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={onDownloadAll}
              title={`Download individual files (${completedCount})`}
              data-testid="compress-download-all-count-btn"
            >
              <Download size={15} />
              <span>Download All ({completedCount})</span>
            </button>

            <button
              type="button"
              className={styles.btnPrimary}
              onClick={onDownloadZip || onDownloadAll}
              title="Download all compressed images"
              data-testid="compress-download-all-zip-btn"
            >
              <Download size={15} />
              <span>Download All</span>
            </button>

            <button
              type="button"
              className={styles.btnSecondary}
              onClick={onStartAgain}
              title="Compress another set of images"
              data-testid="compress-another-btn"
            >
              <ExternalLink size={15} />
              <span>Compress Another</span>
            </button>
          </div>
        </div>

        {/* 3. Center-Aligned Completed Image Cards */}
        <div className={styles.cardsRow} data-testid="compressed-cards-row">
          {queueItems.map((item) => {
            const isComplete = item.status === 'complete';
            const displayUrl = isComplete && item.result?.url ? item.result.url : item.previewUrl;
            const fileSizeDisplay = formatFileSize(
              item.result?.blob?.size ?? item.meta?.size ?? item.file?.size ?? 0,
            );
            const fileName = item.file?.name || 'Image';

            return (
              <div
                key={item.id}
                className={styles.imageCard}
                data-testid={`compressed-card-${item.id}`}
              >
                {/* Image Preview Box */}
                <div className={styles.cardPreviewWrap}>
                  <img
                    src={displayUrl}
                    alt={fileName}
                    className={styles.cardImage}
                    loading="lazy"
                  />

                  {/* Hover download overlay */}
                  <div className={styles.cardOverlay}>
                    <button
                      type="button"
                      className={styles.overlayDownloadBtn}
                      onClick={() => onDownloadSingle(item)}
                      title={`Download ${fileName}`}
                      data-testid={`card-download-btn-${item.id}`}
                    >
                      <Download size={14} />
                      <span>Download</span>
                    </button>
                  </div>

                  {/* Green DONE badge at bottom-left */}
                  {isComplete && (
                    <div className={styles.doneBadge} data-testid="done-badge">
                      <Check size={11} strokeWidth={3} />
                      <span>DONE</span>
                    </div>
                  )}
                </div>

                {/* Filename & Compressed Size below preview */}
                <div className={styles.cardInfo}>
                  <span className={styles.cardName} title={fileName}>
                    {fileName}
                  </span>
                  <span className={styles.cardSize} data-testid="card-compressed-size">
                    {fileSizeDisplay}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default CompressResults;


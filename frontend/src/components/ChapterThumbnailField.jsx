import { useEffect, useRef, useState } from 'react';
import { coursesAPI } from '../services/api';
import useUIStore from '../store/uiStore';
import { buildUploadUrl } from '../utils/uploads';

// Must match COURSE_THUMBNAIL_MAX_BYTES / allowedKinds in backend upload.middleware.js.
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Upload / replace / remove a chapter's cover image. Saves immediately on pick,
 * so it works outside of a parent form submit.
 */
export default function ChapterThumbnailField({ course, onChange, warnResetsReview = false, compact = false }) {
  const { showSuccess, showError } = useUIStore();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(null); // 'upload' | 'remove' | null
  const [localPreview, setLocalPreview] = useState(null);

  useEffect(() => () => {
    if (localPreview) URL.revokeObjectURL(localPreview);
  }, [localPreview]);

  const imageUrl = localPreview || buildUploadUrl(course?.thumbnail);

  const handlePick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      showError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      showError('That image is over 5 MB. Choose a smaller one.');
      return;
    }

    const preview = URL.createObjectURL(file);
    setLocalPreview(preview);
    setBusy('upload');
    try {
      const response = await coursesAPI.uploadThumbnail(course._id, file);
      showSuccess('Thumbnail updated');
      onChange?.(response.data);
    } catch (error) {
      showError(error.response?.data?.error || 'Could not upload the thumbnail. Try again.');
    } finally {
      setLocalPreview(null);
      setBusy(null);
    }
  };

  const handleRemove = async () => {
    setBusy('remove');
    try {
      const response = await coursesAPI.removeThumbnail(course._id);
      showSuccess('Thumbnail removed');
      onChange?.(response.data);
    } catch (error) {
      showError(error.response?.data?.error || 'Could not remove the thumbnail. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <div className={`flex ${compact ? 'items-center gap-3' : 'flex-col gap-3 sm:flex-row sm:items-center sm:gap-4'}`}>
        <div
          className={`relative shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-50 aspect-video ${
            compact ? 'w-28' : 'w-full sm:w-48'
          }`}
        >
          {imageUrl ? (
            <img src={imageUrl} alt={`${course?.title || 'Chapter'} thumbnail`} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-gray-400">No thumbnail</div>
          )}
          {busy === 'upload' && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/70 text-xs font-medium text-gray-600">
              Uploading…
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => inputRef.current?.click()}
              className="btn-secondary text-xs px-3 py-1.5 disabled:opacity-60"
            >
              {course?.thumbnail ? 'Replace thumbnail' : 'Upload thumbnail'}
            </button>
            {course?.thumbnail && (
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={handleRemove}
                className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-500 hover:bg-red-50 disabled:opacity-60"
              >
                {busy === 'remove' ? 'Removing…' : 'Remove'}
              </button>
            )}
          </div>
          <p className="text-xs text-gray-400">JPG, PNG, or WebP · up to 5 MB · 16:9 works best (e.g. 1280×720).</p>
          {warnResetsReview && (
            <p className="text-xs text-amber-600">Changing the thumbnail returns this chapter to draft for re-review.</p>
          )}
        </div>
      </div>
      <input ref={inputRef} type="file" accept={ACCEPT} onChange={handlePick} className="hidden" />
    </div>
  );
}

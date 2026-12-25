const TYPES = ["image/png", "image/jpeg", "image/webp"];

/** For the accept attribute of a file input. */
export const COVER_TYPES = TYPES.join();
export const isCoverType = (file: Blob) => TYPES.includes(file.type);
export const COVER_TYPE_ERROR = "Choose a PNG, JPEG or WebP picture.";

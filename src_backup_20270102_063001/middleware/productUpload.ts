import multer from "multer";
import path from "node:path";

const imageExtensions = [".jpg", ".jpeg", ".png", ".webp"];

const digitalExtensions = [
  ".pdf",
  ".zip",
  ".rar",
  ".7z",
  ".psd",
  ".ai",
  ".eps",
];

const fileFilter: multer.Options["fileFilter"] = (
  req,
  file,
  callback,
) => {
  const extension = path.extname(file.originalname).toLowerCase();

  if (file.fieldname === "thumbnail" || file.fieldname === "images") {
    if (!imageExtensions.includes(extension)) {
      callback(
        new Error("Images must be JPG, JPEG, PNG or WEBP."),
      );
      return;
    }

    callback(null, true);
    return;
  }

  if (file.fieldname === "digitalFile") {
    if (!digitalExtensions.includes(extension)) {
      callback(
        new Error(
          "Digital files must be PDF, ZIP, RAR, 7Z, PSD, AI or EPS.",
        ),
      );
      return;
    }

    callback(null, true);
    return;
  }

  callback(new Error("Unsupported upload field."));
};

export const uploadProductFiles = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024,
    files: 7,
    fields: 15,
  },
}).fields([
  { name: "thumbnail", maxCount: 1 },
  { name: "images", maxCount: 5 },
  { name: "digitalFile", maxCount: 1 },
]);
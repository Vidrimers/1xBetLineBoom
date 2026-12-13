// Middleware: multer конфиг для загрузки файлов
import fs from "fs";
import path from "path";
import multer from "multer";
import { AWARD_IMAGE_UPLOAD_DIR, ROOT_DIR } from "../config.js";

// Создаём папку для наград если не существует
if (!fs.existsSync(AWARD_IMAGE_UPLOAD_DIR)) {
  fs.mkdirSync(AWARD_IMAGE_UPLOAD_DIR, { recursive: true });
}

// Хранилище для изображений наград
const awardImageStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, AWARD_IMAGE_UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const name = `${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}${extension}`;
    cb(null, name);
  },
});

// Upload middleware для изображений наград
const awardImageUpload = multer({
  storage: awardImageStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Только изображения разрешены"));
    }
  },
});

export { awardImageUpload };

// ===== Иконки команд =====
const TEAM_ICON_DIR = path.join(ROOT_DIR, "img", "teams");

if (!fs.existsSync(TEAM_ICON_DIR)) {
  fs.mkdirSync(TEAM_ICON_DIR, { recursive: true });
}

// Имя файла = ключ команды (латиница/цифры/подчёркивание), расширение png|svg
const teamIconStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, TEAM_ICON_DIR);
  },
  filename: (req, file, cb) => {
    const key = String(req.params.teamKey || "team")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${key}${ext}`);
  },
});

const teamIconUpload = multer({
  storage: teamIconStorage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ["image/png", "image/svg+xml", "image/x-icon"].includes(file.mimetype) ||
      /\.(png|svg)$/i.test(file.originalname || "");
    if (ok) cb(null, true);
    else cb(new Error("Только PNG и SVG"));
  },
});

export { teamIconUpload, TEAM_ICON_DIR };

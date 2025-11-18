import { Command } from "commander";
import express from "express";
import multer from "multer";
import swaggerUi from "swagger-ui-express";
import swaggerJsdoc from "swagger-jsdoc";
import fs from "fs";
import path from "path";

const program = new Command();

program
  .requiredOption("-h, --host <string>", "адреса сервера (host)")
  .requiredOption("-p, --port <number>", "порт сервера (port)")
  .requiredOption("-c, --cache <string>", "шлях до директорії кешу (cache)");

program.parse(process.argv);
const options = program.opts();

const cacheDir = path.resolve(options.cache);
if (!fs.existsSync(cacheDir)) {
  console.log(`Директорія кешу не знайдена. Створюю: ${cacheDir}`);
  fs.mkdirSync(cacheDir, { recursive: true });
} else {
  console.log(`Кеш-директорія існує: ${cacheDir}`);
}

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const swaggerOptions = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Inventory API",
      version: "1.0.0",
      description: "API documentation for Inventory service",
    },
  },
  apis: ["./main.js"],
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));


// збереження фото
const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

app.use("/uploads", express.static(uploadDir));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, `${Date.now()}_${file.originalname}`)
});
const upload = multer({ storage });

// масив для збереження інвентаризованих речей
let inventoryList = [];
let nextId = 1;

/**
 * @openapi
 * /register:
 *   post:
 *     summary: Create a new inventory item
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               inventory_name:
 *                 type: string
 *               description:
 *                 type: string
 *               photo:
 *                 type: string
 *                 format: binary
 *     responses:
 *       201:
 *         description: Item created
 */

// POST /register
app.post("/register", upload.single("photo"), (req, res) => {
  console.log("POST /register called");
  console.log("Body:", req.body);
  console.log("File:", req.file);
  const { inventory_name, description } = req.body;

  if (!inventory_name) {
    return res.status(400).send("Bad Request: inventory_name обов'язкове");
  }

  const newItem = {
    id: nextId++,
    name: inventory_name,
    description: description || "",
    photo: req.file ? req.file.filename : null
  };

  inventoryList.push(newItem);
  res.status(201).json(newItem);
});


/**
 * @openapi
 * /inventory:
 *   get:
 *     summary: Отримати всі інвентарні записи
 *     responses:
 *       200:
 *         description: Список інвентаря
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id:
 *                     type: integer
 *                   name:
 *                     type: string
 *                   description:
 *                     type: string
 *                   photo_url:
 *                     type: string
 *                     nullable: true
 */

// GET /inventory
app.get("/inventory", (req, res) => {
  const result = inventoryList.map(item => ({
    id: item.id,
    name: item.name,
    description: item.description,
    photo_url: item.photo ? `/inventory/${item.id}/photo` : null
  }));
  res.status(200).json(result);
});


/**
 * @openapi
 * /inventory/{id}:
 *   get:
 *     summary: Отримати один інвентарний запис за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID елемента інвентаря
 *     responses:
 *       200:
 *         description: Знайдений елемент
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: integer
 *                 name:
 *                   type: string
 *                 description:
 *                   type: string
 *                 photo_url:
 *                   type: string
 *                   nullable: true
 *       404:
 *         description: Елемент не знайдено
 */

// GET /inventory/:id
app.get("/inventory/:id", (req, res) => {
  const id = Number(req.params.id);
  const item = inventoryList.find(i => i.id === id);

  if (!item) return res.status(404).send("Not Found");

  const result = {
    id: item.id,
    name: item.name,
    description: item.description,
    photo_url: item.photo ? `/inventory/${item.id}/photo` : null
  };

  res.status(200).json(result);
});


/**
 * @openapi
 * /inventory/{id}:
 *   put:
 *     summary: Оновити інвентарний запис
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID елемента інвентаря
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               inventory_name:
 *                 type: string
 *               description:
 *                 type: string
 *     responses:
 *       200:
 *         description: Елемент оновлено
 *       404:
 *         description: Елемент не знайдено
 */

// PUT /inventory/:id
app.put("/inventory/:id", (req, res) => {
  const id = Number(req.params.id);
  const item = inventoryList.find(i => i.id === id);

  if (!item) return res.status(404).send("Not Found");

  const { inventory_name, description } = req.body;
  if (inventory_name) item.name = inventory_name;
  if (description) item.description = description;

  res.status(200).json(item);
});


/**
 * @openapi
 * /inventory/{id}/photo:
 *   get:
 *     summary: Отримати фото інвентарного елемента
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID елемента інвентаря
 *     responses:
 *       200:
 *         description: Фото успішно повернуто
 *         content:
 *           image/jpeg:
 *             schema:
 *               type: string
 *               format: binary
 *       404:
 *         description: Фото або елемент не знайдено
 */

// GET /inventory/:id/photo
app.get("/inventory/:id/photo", (req, res) => {
  const id = Number(req.params.id);
  const item = inventoryList.find(i => i.id === id);

  if (!item || !item.photo) return res.status(404).send("Not Found");

  const photoPath = path.join(uploadDir, item.photo);
  if (!fs.existsSync(photoPath)) return res.status(404).send("Photo Not Found");

  res.setHeader("Content-Type", "image/jpeg");
  res.sendFile(photoPath);
});


/**
 * @openapi
 * /inventory/{id}/photo:
 *   put:
 *     summary: Оновити фото інвентарного елемента
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID елемента інвентаря
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               photo:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Фото оновлено успішно
 *       400:
 *         description: Немає файлу photo
 *       404:
 *         description: Елемент не знайдено
 */

// PUT /inventory/:id/photo
app.put("/inventory/:id/photo", upload.single("photo"), (req, res) => {
  const id = Number(req.params.id);
  const item = inventoryList.find(i => i.id === id);

  if (!item) return res.status(404).send("Not Found");

  if (!req.file) return res.status(400).send("Bad Request: photo file required");

  // Видаляю старе фото, якщо є
  if (item.photo) {
    const oldPath = path.join(uploadDir, item.photo);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }

  item.photo = req.file.filename;
  res.status(200).json(item);
});


/**
 * @openapi
 * /inventory/{id}:
 *   delete:
 *     summary: Видалити елемент інвентаря
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID елемента, який потрібно видалити
 *     responses:
 *       200:
 *         description: Елемент успішно видалено
 *       404:
 *         description: Елемент не знайдено
 */


// DELETE /inventory/:id
app.delete("/inventory/:id", (req, res) => {
  const id = Number(req.params.id);
  const index = inventoryList.findIndex(i => i.id === id);

  if (index === -1) return res.status(404).send("Not Found");

  const item = inventoryList[index];
  if (item.photo) {
    const photoPath = path.join(uploadDir, item.photo);
    if (fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
  }

  inventoryList.splice(index, 1);
  res.status(200).send("Deleted successfully");
});


/**
 * @openapi
 * /RegisterForm.html:
 *   get:
 *     summary: Отримати HTML форму для створення нового інвентаря
 *     responses:
 *       200:
 *         description: HTML сторінка форми
 *         content:
 *           text/html:
 *             schema:
 *               type: string
 *       404:
 *         description: Файл не знайдено
 */

// GET /RegisterForm.html
app.get("/RegisterForm.html", (req, res) => {
  const filePath = path.join(process.cwd(), "RegisterForm.html");
  if (!fs.existsSync(filePath)) return res.status(404).send("File Not Found");
  res.sendFile(filePath);
});


/**
 * @openapi
 * /SearchForm.html:
 *   get:
 *     summary: Отримати HTML форму для пошуку інвентаря
 *     responses:
 *       200:
 *         description: HTML сторінка форми пошуку
 *         content:
 *           text/html:
 *             schema:
 *               type: string
 *       404:
 *         description: Файл не знайдено
 */

// GET /SearchForm.html
app.get("/SearchForm.html", (req, res) => {
  const filePath = path.join(process.cwd(), "SearchForm.html");
  if (!fs.existsSync(filePath)) return res.status(404).send("File Not Found");
  res.sendFile(filePath);
});


/**
 * @openapi
 * /search:
 *   post:
 *     summary: Пошук елемента інвентаря за ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/x-www-form-urlencoded:
 *           schema:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *                 description: ID елемента
 *               has_photo:
 *                 type: string
 *                 description: 'on - якщо потрібно додати посилання на фото'
 *     responses:
 *       200:
 *         description: Повертає знайдений елемент
 *       404:
 *         description: Елемент не знайдено
 */

// POST /search
app.post("/search", (req, res) => {
  const id = Number(req.body.id);
  const hasPhoto = req.body.has_photo === "on"

  const item = inventoryList.find(i => i.id === id);
  if (!item) return res.status(404).send("Not Found");

  const result = { ...item };
  if (hasPhoto && item.photo) result.description += `\nФото: /inventory/${item.id}/photo`;

  res.status(200).json(result);
});

// Обробка будь-яких інших методів
app.use((req, res) => {
  res.status(404).send("Not Found");
});

app.listen(options.port, options.host, () => {
  console.log(`Сервер запущено на http://${options.host}:${options.port}`);
});
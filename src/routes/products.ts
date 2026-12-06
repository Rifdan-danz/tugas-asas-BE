
import { Router } from "express";
import { RowDataPacket } from "mysql2";
import db from "../config/db";
import auth from "../middleware/auth";
import role from "../middleware/role";
import multer from "multer";
import cloudinary from "../config/cloudinary";

const router = Router();
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 2 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        if (!file.mimetype.startsWith("image/")) {
            return cb(new Error("File harus berupa gambar!"));
        }

        cb(null, true);
    }
});

// GET SEMUA PRODUK
router.get("/", async (req, res) => {
    try {
        const [products] = await db.execute<RowDataPacket[]>(
            `SELECT products.*, categories.name AS category_name
            FROM products
            LEFT JOIN categories ON products.category_id = categories.id
            ORDER BY products.id DESC`
        );

        return res.status(200).json({
            message: "Berhasil mengambil produk!",
            data: products
        });

    } catch (error) {
        console.error(error);
        return res.status(500).json({
            message: "Terjadi kesalahan pada server!"
        });
    }
});

// GET DETAIL PRODUK
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const [rows] = await db.execute<RowDataPacket[]>(
            `SELECT products.*, categories.name AS category_name
            FROM products
            LEFT JOIN categories ON products.category_id = categories.id
            WHERE products.id = ?`,
            [id]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                message: "Produk tidak ditemukan!"
            });
        }

        return res.status(200).json({
            message: "Berhasil mengambil detail produk!",
            data: rows[0]
        });

    } catch (error) {
        console.error(error);
        return res.status(500).json({
            message: "Terjadi kesalahan pada server!"
        });
    }
});

// TAMBAH PRODUK
router.post("/", auth, role(["admin"]), upload.single("image"), async (req, res) => {
    try {
        const { category_id, name, description, price, stock } = req.body;

        if (!category_id || !name || price === undefined || stock === undefined) {
            return res.status(400).json({
                message: "Kategori, nama, harga, dan stok wajib diisi!"
            });
        }

        if (
            !Number.isInteger(Number(category_id)) ||
            !Number.isFinite(Number(price)) ||
            Number(price) < 0 ||
            !Number.isInteger(Number(stock)) ||
            Number(stock) < 0
        ) {
            return res.status(400).json({
                message: "Kategori, harga, atau stok tidak valid!"
            });
        }

        const [category] = await db.execute<RowDataPacket[]>(
            "SELECT id FROM categories WHERE id = ?",
            [category_id]
        );

        if (category.length === 0) {
            return res.status(404).json({
                message: "Kategori tidak ditemukan!"
            });
        }

        if (!req.file) {
            return res.status(400).json({
                message: "Gambar produk wajib diunggah!"
            });
        }

        const imageUrl = await new Promise<string>((resolve, reject) => {
            const stream = cloudinary.uploader.upload_stream(
                {
                    folder: "pokomart/products",
                    resource_type: "image"
                },
                (error, result) => {
                    if (error || !result) {
                        return reject(error || new Error("Upload gagal!"));
                    }

                    resolve(result.secure_url);
                }
            );

            stream.end(req.file!.buffer);
        });

        const [result] = await db.execute(
            `INSERT INTO products
            (category_id, name, description, price, stock, image)
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                category_id,
                name.trim(),
                description || null,
                price,
                stock,
                imageUrl
            ]
        );

        return res.status(201).json({
            message: "Produk berhasil ditambahkan!",
            image: imageUrl
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Produk gagal ditambahkan!"
        });
    }
});


router.put("/:id", auth, role(["admin"]), upload.single("image"), async (req, res) => {
    try {
        const { id } = req.params;
        const { category_id, name, description, price, stock } = req.body;

        if (!category_id || !name || price === undefined || stock === undefined) {
            return res.status(400).json({
                message: "Data produk wajib diisi!"
            });
        }

        const [products] = await db.execute<RowDataPacket[]>(
            "SELECT * FROM products WHERE id = ?",
            [id]
        );

        if (products.length === 0) {
            return res.status(404).json({
                message: "Produk tidak ditemukan!"
            });
        }

        const [categories] = await db.execute<RowDataPacket[]>(
            "SELECT id FROM categories WHERE id = ?",
            [category_id]
        );

        if (categories.length === 0) {
            return res.status(404).json({
                message: "Kategori tidak ditemukan!"
            });
        }

        if (
            !Number.isInteger(Number(category_id)) ||
            !Number.isFinite(Number(price)) ||
            Number(price) < 0 ||
            !Number.isInteger(Number(stock)) ||
            Number(stock) < 0
        ) {
            return res.status(400).json({
                message: "Kategori, harga, atau stok tidak valid!"
            });
        }

        let image = products[0].image;

        if (req.file) {
            image = await new Promise<string>((resolve, reject) => {
                const stream = cloudinary.uploader.upload_stream(
                    {
                        folder: "pokomart/products",
                        resource_type: "image"
                    },
                    (error, result) => {
                        if (error || !result) {
                            return reject(error || new Error("Upload gagal!"));
                        }

                        resolve(result.secure_url);
                    }
                );

                stream.end(req.file!.buffer);
            });
        }

        await db.execute(
            `UPDATE products
            SET category_id = ?, name = ?, description = ?,
                price = ?, stock = ?, image = ?
            WHERE id = ?`,
            [
                category_id,
                name.trim(),
                description || null,
                price,
                stock,
                image,
                id
            ]
        );

        return res.status(200).json({
            message: "Produk berhasil diubah!",
            image
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Produk gagal diubah!"
        });
    }
});


router.delete("/:id", auth, role(["admin"]), async (req, res) => {
    try {
        const { id } = req.params;

        const [result] = await db.execute(
            "DELETE FROM products WHERE id = ?",
            [id]
        );

        const [check] = await db.execute<RowDataPacket[]>(
            "SELECT id FROM products WHERE id = ?",
            [id]
        );

        if (check.length > 0) {
            return res.status(500).json({
                message: "Produk gagal dihapus!"
            });
        }

        return res.status(200).json({
            message: "Produk berhasil dihapus!"
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Produk gagal dihapus!"
        });
    }
});


export default router;


import { Router } from "express";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import db from "../config/db";
import auth from "../middleware/auth";
import role from "../middleware/role";

const router = Router();

// GET SEMUA KATEGORI
router.get("/", auth, async (req, res) => {
    try {
        const [categories] = await db.execute<RowDataPacket[]>(
            "SELECT * FROM categories ORDER BY id DESC"
        );

        return res.status(200).json({
            message: "Berhasil mengambil kategori!",
            data: categories
        });
    } catch (error) {
        return res.status(500).json({
            message: "Terjadi kesalahan pada server!"
        });
    }
});

// TAMBAH KATEGORI
router.post("/", auth, role(["admin"]), async (req, res) => {
    try {
        const { name, description } = req.body;

        if (!name) {
            return res.status(400).json({
                message: "Nama kategori wajib diisi!"
            });
        }

        const [result] = await db.execute<ResultSetHeader>(
            "INSERT INTO categories (name, description) VALUES (?, ?)",
            [name, description || null]
        );

        return res.status(201).json({
            message: "Kategori berhasil ditambahkan!",
            id: result.insertId
        });
    } catch (error) {
        return res.status(500).json({
            message: "Terjadi kesalahan pada server!"
        });
    }
});

// UPDATE KATEGORI
router.put("/:id", auth, role(["admin"]), async (req, res) => {
    try {
        const { name, description } = req.body;
        const { id } = req.params;

        if (!name) {
            return res.status(400).json({
                message: "Nama kategori wajib diisi!"
            });
        }

        const [result] = await db.execute<ResultSetHeader>(
            "UPDATE categories SET name = ?, description = ? WHERE id = ?",
            [name, description || null, id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Kategori tidak ditemukan!"
            });
        }

        return res.status(200).json({
            message: "Kategori berhasil diubah!"
        });
    } catch (error) {
        return res.status(500).json({
            message: "Terjadi kesalahan pada server!"
        });
    }
});

// HAPUS KATEGORI
router.delete("/:id", auth, role(["admin"]), async (req, res) => {
    try {
        const { id } = req.params;

        const [result] = await db.execute<ResultSetHeader>(
            "DELETE FROM categories WHERE id = ?",
            [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Kategori tidak ditemukan!"
            });
        }

        return res.status(200).json({
            message: "Kategori berhasil dihapus!"
        });
    } catch (error) {
        return res.status(500).json({
            message: "Kategori gagal dihapus! Periksa apakah kategori masih digunakan produk."
        });
    }
});

export default router;

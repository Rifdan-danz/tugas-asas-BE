
import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { RowDataPacket } from "mysql2";
import db from "../config/db";

const router = Router();

// REGISTER
router.post("/register", async (req, res) => {
    try {
        const { name, email, password, phone, address } = req.body;

        // Validasi input
        if (!name || !email || !password) {
            return res.status(400).json({
                message: "Nama, email, dan password wajib diisi!"
            });
        }

        if (typeof name !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string" ||
            password.length < 8) {
            return res.status(400).json({
                message: "Data tidak valid atau password minimal 8 karakter!"
            });
        }

        // Cek email
        const [existingUser] = await db.execute<RowDataPacket[]>(
            "SELECT id FROM users WHERE email = ?",
            [email.trim()]
        );

        if (existingUser.length > 0) {
            return res.status(409).json({
                message: "Email sudah terdaftar!"
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Simpan pelanggan
        const [result]: any = await db.execute(
            `INSERT INTO users
            (name, email, password, phone, address, role)
            VALUES (?, ?, ?, ?, ?, 'pelanggan')`,
            [
                name.trim(),
                email.trim(),
                hashedPassword,
                phone || null,
                address || null
            ]
        );

        return res.status(201).json({
            message: "Registrasi berhasil!",
            data: {
                id: result.insertId,
                name,
                email,
                role: "pelanggan"
            }
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Terjadi kesalahan pada server!"
        });
    }
});

// LOGIN
router.post("/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password ||
            typeof email !== "string" ||
            typeof password !== "string") {
            return res.status(400).json({
                message: "Email dan password wajib diisi!"
            });
        }

        // Cari user berdasarkan email
        const [rows] = await db.execute<RowDataPacket[]>(
            "SELECT * FROM users WHERE email = ?",
            [email.trim()]
        );

        if (rows.length === 0) {
            return res.status(401).json({
                message: "Email atau password salah!"
            });
        }

        const user = rows[0];

        // Cocokkan password
        const isMatch = await bcrypt.compare(
            password,
            user.password
        );

        if (!isMatch) {
            return res.status(401).json({
                message: "Email atau password salah!"
            });
        }

        // Buat JWT
        const token = jwt.sign(
            {
                id: user.id,
                role: user.role
            },
            process.env.JWT_SECRET as string,
            {
                expiresIn: "1d"
            }
        );

        return res.status(200).json({
            message: "Login berhasil!",
            token,
            data: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Terjadi kesalahan pada server!"
        });
    }
});

export default router;

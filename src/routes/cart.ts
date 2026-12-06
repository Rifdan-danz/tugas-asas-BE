
import { Router } from "express";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import db from "../config/db";
import auth from "../middleware/auth";

const router = Router();

// TAMBAH PRODUK KE KERANJANG
router.post("/", auth, async (req, res) => {
    const connection = await db.getConnection();

    try {
        const { product_id, quantity } = req.body;
        const user_id = req.user!.id;

        if (
            !product_id ||
            !Number.isInteger(Number(product_id)) ||
            !Number.isInteger(Number(quantity)) ||
            Number(quantity) < 1
        ) {
            return res.status(400).json({
                message: "Produk dan jumlah barang tidak valid!"
            });
        }

        await connection.beginTransaction();

        // Cek produk dan stok
        const [products] = await connection.execute<RowDataPacket[]>(
            "SELECT id, stock FROM products WHERE id = ? FOR UPDATE",
            [product_id]
        );

        if (products.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                message: "Produk tidak ditemukan!"
            });
        }

        const product = products[0];

        // Cari keranjang pelanggan
        const [carts] = await connection.execute<RowDataPacket[]>(
            "SELECT id FROM carts WHERE user_id = ? LIMIT 1",
            [user_id]
        );

        let cart_id: number;

        if (carts.length === 0) {
            const [cartResult] = await connection.execute<ResultSetHeader>(
                "INSERT INTO carts (user_id) VALUES (?)",
                [user_id]
            );

            cart_id = cartResult.insertId;
        } else {
            cart_id = carts[0].id;
        }

        // Cek produk di keranjang
        const [details] = await connection.execute<RowDataPacket[]>(
            `SELECT id, quantity FROM cart_details
            WHERE cart_id = ? AND product_id = ?`,
            [cart_id, product_id]
        );

        const currentQuantity = details.length > 0
            ? Number(details[0].quantity)
            : 0;

        const totalQuantity = currentQuantity + Number(quantity);

        if (totalQuantity > Number(product.stock)) {
            await connection.rollback();

            return res.status(400).json({
                message: "Jumlah barang melebihi stok tersedia!"
            });
        }

        if (details.length > 0) {
            await connection.execute(
                "UPDATE cart_details SET quantity = ? WHERE id = ?",
                [totalQuantity, details[0].id]
            );
        } else {
            await connection.execute(
                `INSERT INTO cart_details
                (cart_id, product_id, quantity)
                VALUES (?, ?, ?)`,
                [cart_id, product_id, quantity]
            );
        }

        await connection.commit();

        return res.status(201).json({
            message: "Produk berhasil ditambahkan ke keranjang!"
        });

    } catch (error) {
        await connection.rollback();
        console.error(error);

        return res.status(500).json({
            message: "Gagal menambahkan produk ke keranjang!"
        });
    } finally {
        connection.release();
    }
});


// GET ISI KERANJANG
router.get("/", auth, async (req, res) => {
    try {
        const user_id = req.user!.id;

        const [cart] = await db.execute<RowDataPacket[]>(
            `SELECT
                cart_details.id,
                products.id AS product_id,
                products.name,
                products.price,
                products.image,
                cart_details.quantity,
                (products.price * cart_details.quantity) AS subtotal
            FROM carts
            JOIN cart_details ON carts.id = cart_details.cart_id
            JOIN products ON cart_details.product_id = products.id
            WHERE carts.user_id = ?`,
            [user_id]
        );

        return res.status(200).json({
            message: "Berhasil mengambil keranjang!",
            data: cart
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Gagal mengambil keranjang!"
        });
    }
});


router.put("/:id", auth, async (req, res) => {
    try {
        const { id } = req.params;
        const { quantity } = req.body;
        const user_id = req.user!.id;

        if (!Number.isInteger(Number(quantity)) || Number(quantity) < 1) {
            return res.status(400).json({
                message: "Jumlah barang tidak valid!"
            });
        }

        const [items] = await db.execute<RowDataPacket[]>(
            `SELECT cart_details.id, products.stock
            FROM cart_details
            JOIN carts ON cart_details.cart_id = carts.id
            JOIN products ON cart_details.product_id = products.id
            WHERE cart_details.id = ? AND carts.user_id = ?`,
            [id, user_id]
        );

        if (items.length === 0) {
            return res.status(404).json({
                message: "Barang di keranjang tidak ditemukan!"
            });
        }

        if (Number(quantity) > Number(items[0].stock)) {
            return res.status(400).json({
                message: "Jumlah melebihi stok tersedia!"
            });
        }

        await db.execute(
            "UPDATE cart_details SET quantity = ? WHERE id = ?",
            [quantity, id]
        );

        return res.status(200).json({
            message: "Jumlah barang berhasil diubah!"
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Gagal mengubah jumlah barang!"
        });
    }
});


router.delete("/:id", auth, async (req, res) => {
    try {
        const { id } = req.params;
        const user_id = req.user!.id;

        const [result] = await db.execute(
            `DELETE cart_details FROM cart_details
            JOIN carts ON cart_details.cart_id = carts.id
            WHERE cart_details.id = ? AND carts.user_id = ?`,
            [id, user_id]
        );

        const [check] = await db.execute<RowDataPacket[]>(
            `SELECT id FROM cart_details WHERE id = ?`,
            [id]
        );

        if (check.length > 0) {
            return res.status(500).json({
                message: "Barang gagal dihapus!"
            });
        }

        return res.status(200).json({
            message: "Barang berhasil dihapus dari keranjang!"
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Gagal menghapus barang!"
        });
    }
});


export default router;

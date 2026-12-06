import express from "express";
import db from "../config/db";
import auth from "../middleware/auth";
import role from "../middleware/role";

const router = express.Router();

// CHECKOUT
router.post("/checkout", auth, async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const { shipping_address, payment_method } = req.body;

    if (!shipping_address || !payment_method) {
      return res.status(400).json({
        message: "Alamat pengiriman dan metode pembayaran wajib diisi!",
      });
    }

    if (!["cod", "transfer", "ewallet"].includes(payment_method)) {
      return res.status(400).json({
        message: "Metode pembayaran tidak valid!",
      });
    }

    const connection = await db.getConnection();

    try {
      await connection.beginTransaction();

      // Ambil keranjang pelanggan
      const [carts]: any = await connection.query(
        "SELECT id FROM carts WHERE user_id = ?",
        [userId],
      );

      if (carts.length === 0) {
        await connection.rollback();
        return res.status(400).json({
          message: "Keranjang masih kosong!",
        });
      }

      const cartId = carts[0].id;

      // Ambil barang dalam keranjang
      const [items]: any = await connection.query(
        `SELECT
                    cd.product_id,
                    cd.quantity,
                    p.name,
                    p.price,
                    p.stock
                FROM cart_details cd
                JOIN products p ON cd.product_id = p.id
                WHERE cd.cart_id = ?
                FOR UPDATE`,
        [cartId],
      );

      if (items.length === 0) {
        await connection.rollback();
        return res.status(400).json({
          message: "Keranjang masih kosong!",
        });
      }

      let totalPrice = 0;

      for (const item of items) {
        if (item.quantity <= 0 || item.stock < item.quantity) {
          throw new Error(`Stok ${item.name} tidak mencukupi!`);
        }

        totalPrice += Number(item.price) * item.quantity;
      }

      // Buat nomor pesanan
      const orderNumber = "POKO-" + Date.now() + "-" + userId;

      // Simpan pesanan
      const [orderResult]: any = await connection.query(
        `INSERT INTO orders
                (user_id, order_number, total_price, shipping_address)
                VALUES (?, ?, ?, ?)`,
        [userId, orderNumber, totalPrice, shipping_address],
      );

      const orderId = orderResult.insertId;

      // Simpan detail pesanan dan kurangi stok
      for (const item of items) {
        const subtotal = Number(item.price) * item.quantity;

        await connection.query(
          `INSERT INTO order_details
                    (order_id, product_id, product_name, price, quantity, subtotal)
                    VALUES (?, ?, ?, ?, ?, ?)`,
          [
            orderId,
            item.product_id,
            item.name,
            item.price,
            item.quantity,
            subtotal,
          ],
        );

        await connection.query(
          `UPDATE products
                    SET stock = stock - ?
                    WHERE id = ?`,
          [item.quantity, item.product_id],
        );
      }

      // Simpan pembayaran
      await connection.query(
        `INSERT INTO payments
                (order_id, payment_method)
                VALUES (?, ?)`,
        [orderId, payment_method],
      );

      // Kosongkan keranjang
      await connection.query("DELETE FROM cart_details WHERE cart_id = ?", [
        cartId,
      ]);

      await connection.commit();

      return res.status(201).json({
        message: "Checkout berhasil!",
        data: {
          order_id: orderId,
          order_number: orderNumber,
          total_price: totalPrice,
          payment_method,
          status: "menunggu",
        },
      });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  } catch (error: any) {
    console.error(error);

    return res.status(500).json({
      message: error.message || "Checkout gagal!",
    });
  }
});

// GET RIWAYAT PESANAN PELANGGAN
router.get("/", auth, async (req, res) => {
  try {
    const userId = (req as any).user.id;

    const [orders]: any = await db.query(
      `SELECT
                id,
                order_number,
                total_price,
                shipping_address,
                status,
                created_at
            FROM orders
            WHERE user_id = ?
            ORDER BY created_at DESC`,
      [userId],
    );

    return res.status(200).json({
      message: "Berhasil mengambil riwayat pesanan!",
      data: orders,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Gagal mengambil riwayat pesanan!",
    });
  }
});

// GET SEMUA PESANAN ADMIN
router.get("/admin/all", auth, role(["admin"]), async (req, res) => {
  try {
    const [orders]: any = await db.query(
      `SELECT
                orders.id,
                orders.order_number,
                orders.total_price,
                orders.shipping_address,
                orders.status,
                orders.created_at,
                users.name AS customer_name,
                users.email AS customer_email,
                users.phone AS customer_phone,
                payments.id AS payment_id,
                payments.payment_method,
                payments.payment_status
            FROM orders
            JOIN users ON orders.user_id = users.id
            LEFT JOIN payments ON payments.order_id = orders.id
            ORDER BY orders.created_at DESC`,
    );

    return res.status(200).json({
      message: "Berhasil mengambil semua pesanan!",
      data: orders,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Gagal mengambil semua pesanan!",
    });
  }
});

// GET DETAIL PESANAN
router.get("/:id", auth, async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const orderId = req.params.id;

    // Ambil data pesanan
    const [orders]: any = await db.query(
      `SELECT
                id,
                order_number,
                total_price,
                shipping_address,
                status,
                created_at
            FROM orders
            WHERE id = ? AND user_id = ?`,
      [orderId, userId],
    );

    if (orders.length === 0) {
      return res.status(404).json({
        message: "Pesanan tidak ditemukan!",
      });
    }

    // Ambil detail barang
    const [details]: any = await db.query(
      `SELECT
                product_id,
                product_name,
                price,
                quantity,
                subtotal
            FROM order_details
            WHERE order_id = ?`,
      [orderId],
    );

    // Ambil informasi pembayaran
    const [payments]: any = await db.query(
      `SELECT
                payment_method,
                payment_status,
                created_at
            FROM payments
            WHERE order_id = ?`,
      [orderId],
    );

    return res.status(200).json({
      message: "Berhasil mengambil detail pesanan!",
      data: {
        ...orders[0],
        items: details,
        payments: payments,
      },
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Gagal mengambil detail pesanan!",
    });
  }
});

// UPDATE STATUS PESANAN ADMIN
router.put("/:id/status", auth, role(["admin"]), async (req, res) => {
  try {
    const orderId = req.params.id;
    const { status } = req.body;

    const allowedStatus = [
      "menunggu",
      "diproses",
      "dikirim",
      "selesai",
      "dibatalkan",
    ];

    if (!allowedStatus.includes(status)) {
      return res.status(400).json({
        message: "Status pesanan tidak valid!",
      });
    }

    const [orders]: any = await db.query("SELECT id FROM orders WHERE id = ?", [
      orderId,
    ]);

    if (orders.length === 0) {
      return res.status(404).json({
        message: "Pesanan tidak ditemukan!",
      });
    }

    await db.query("UPDATE orders SET status = ? WHERE id = ?", [
      status,
      orderId,
    ]);

    return res.status(200).json({
      message: "Status pesanan berhasil diperbarui!",
      data: {
        order_id: orderId,
        status: status,
      },
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Gagal memperbarui status pesanan!",
    });
  }
});

// CANCEL PESANAN PELANGGAN
router.put("/:id/cancel", auth, role(["pelanggan"]), async (req, res) => {
  const connection = await db.getConnection();

  try {
    const userId = (req as any).user.id;
    const orderId = req.params.id;

    await connection.beginTransaction();

    // Cek pesanan milik pelanggan
    const [orders]: any = await connection.query(
      `SELECT id, status
            FROM orders
            WHERE id = ? AND user_id = ?
            FOR UPDATE`,
      [orderId, userId],
    );

    if (orders.length === 0) {
      await connection.rollback();

      return res.status(404).json({
        message: "Pesanan tidak ditemukan!",
      });
    }

    if (orders[0].status !== "menunggu") {
      await connection.rollback();

      return res.status(400).json({
        message: "Pesanan tidak dapat dibatalkan!",
      });
    }

    // Ambil detail produk pesanan
    const [details]: any = await connection.query(
      `SELECT product_id, quantity
            FROM order_details
            WHERE order_id = ?`,
      [orderId],
    );

    // Kembalikan stok
    for (const item of details) {
      await connection.query(
        `UPDATE products
                SET stock = stock + ?
                WHERE id = ?`,
        [item.quantity, item.product_id],
      );
    }

    // Ubah status pesanan
    await connection.query(
      `UPDATE orders
            SET status = 'dibatalkan'
            WHERE id = ?`,
      [orderId],
    );

    await connection.commit();

    return res.status(200).json({
      message: "Pesanan berhasil dibatalkan dan stok dikembalikan!",
    });
  } catch (error) {
    await connection.rollback();
    console.error(error);

    return res.status(500).json({
      message: "Gagal membatalkan pesanan!",
    });
  } finally {
    connection.release();
  }
});

// GET PEMBAYARAN PELANGGAN
router.get("/:id/payment", auth, async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const orderId = req.params.id;

    const [payments]: any = await db.query(
      `SELECT
                p.id,
                p.order_id,
                p.payment_method,
                p.payment_status,
                p.created_at
            FROM payments p
            JOIN orders o ON p.order_id = o.id
            WHERE p.order_id = ? AND o.user_id = ?`,
      [orderId, userId],
    );

    if (payments.length === 0) {
      return res.status(404).json({
        message: "Pembayaran tidak ditemukan!",
      });
    }

    return res.status(200).json({
      message: "Berhasil mengambil data pembayaran!",
      data: payments,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Gagal mengambil data pembayaran!",
    });
  }
});

// UPDATE STATUS PEMBAYARAN ADMIN
router.put("/:id/payment", auth, role(["admin"]), async (req, res) => {
  try {
    const paymentId = req.params.id;
    const { payment_status } = req.body;

    if (!["berhasil", "gagal"].includes(payment_status)) {
      return res.status(400).json({
        message: "Status pembayaran tidak valid!",
      });
    }

    const [payments]: any = await db.query(
      "SELECT id FROM payments WHERE id = ?",
      [paymentId],
    );

    if (payments.length === 0) {
      return res.status(404).json({
        message: "Pembayaran tidak ditemukan!",
      });
    }

    await db.query(
      `UPDATE payments
            SET payment_status = ?
            WHERE id = ?`,
      [payment_status, paymentId],
    );

    return res.status(200).json({
      message: "Status pembayaran berhasil diperbarui!",
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Gagal memperbarui status pembayaran!",
    });
  }
});

export default router;

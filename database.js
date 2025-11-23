const mysql = require('mysql2');
require('dotenv').config();

// Conexión a MySQL
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10
});

const promisePool = pool.promise();

const initDB = async () => {
    try {
        // Pilar 1 - Login
        await promisePool.query(`CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(255) UNIQUE,
            password VARCHAR(255)
        )`);

        // Pilar 2 - Cifrado Simétrico
        await promisePool.query(`CREATE TABLE IF NOT EXISTS payrolls (
            id INT AUTO_INCREMENT PRIMARY KEY,
            employee VARCHAR(255),
            salary_iv VARCHAR(255),
            salary_content TEXT
        )`);

        // Pilar 3 - Firma Digital
        await promisePool.query(`CREATE TABLE IF NOT EXISTS contracts (
            id INT AUTO_INCREMENT PRIMARY KEY,
            document_hash VARCHAR(255),
            digital_signature TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`);

        console.log("Tablas de Base de Datos verificadas/creadas en XAMPP.");
    } catch (err) {
        console.error("Error en Base de Datos:", err.message);
    }
};

initDB();
module.exports = promisePool;
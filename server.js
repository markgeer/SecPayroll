const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const cors = require('cors');
const path = require('path');
const CryptoUtils = require('./cryptoUtils');
const db = require('./database');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

//llaves RSA del servidor al iniciar (Para Firma y Cifrado Híbrido)
const serverKeys = CryptoUtils.generateKeyPair();
console.log("Llaves de Seguridad Generadas.");

// PILAR 1: LOGIN
app.post('/api/register', async (req, res) => {
    try {
        const { username, password } = req.body;
        const hashedPassword = await bcrypt.hash(password, 10); // Hashing seguro
        await db.query("INSERT INTO users (username, password) VALUES (?, ?)", [username, hashedPassword]);
        res.json({ success: true, msg: "Usuario registrado" });
    } catch (e) { res.status(500).json({ success: false, error: "Usuario ya existe" }); }
});

app.post('/api/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        const [rows] = await db.query("SELECT * FROM users WHERE username = ?", [username]);
        if (rows.length === 0) return res.status(404).json({ success: false, error: "Usuario no encontrado" });

        const valid = await bcrypt.compare(password, rows[0].password); // Comparar Hash
        if (valid) res.json({ success: true });
        else res.status(401).json({ success: false, error: "Contraseña incorrecta" });
    } catch (e) { res.status(500).json({ success: false }); }
});

// PILAR 2 DATOS EN REPOSO 
app.post('/api/payroll', async (req, res) => {
    try {
        const { employee, salary } = req.body;
        const encrypted = CryptoUtils.encryptData(salary); // Cifrar Salario
        await db.query("INSERT INTO payrolls (employee, salary_iv, salary_content) VALUES (?, ?, ?)", 
            [employee, encrypted.iv, encrypted.content]);
        res.json({ success: true, msg: "Nómina guardada cifrada." });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});
//EDITAR NÓMINA usando cifrado híbrido

app.get('/api/payrolls', async (req, res) => {
    try {
        const [rows] = await db.query("SELECT * FROM payrolls");
        const decrypted = rows.map(row => ({
            id: row.id,
            employee: row.employee,
            salary: CryptoUtils.decryptData({ iv: row.salary_iv, content: row.salary_content })
        }));
        res.json({ success: true, payrolls: decrypted });
    } catch (e) { 
        res.status(500).json({ success: false, error: e.message }); 
    }
});

//EDITAR NÓMINA usando cifrado híbrido
app.post('/api/payroll/edit-secure', async (req, res) => {
    try {
        const { encryptedKey, encryptedData, iv } = req.body;

        console.log("Sobre Digital recibido");

        // 1. Descifrar la llave AES usando RSA Privada (OAEP)
        const aesKeyBuffer = crypto.privateDecrypt(
            { 
                key: serverKeys.privateKey, 
                padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
                oaepHash: "sha256"
            },
            Buffer.from(encryptedKey, 'base64')
        );

        console.log("Llave AES descifrada, longitud:", aesKeyBuffer.length, "bytes");

        const ivBuffer = Buffer.from(iv, 'hex');

        const decipher = crypto.createDecipheriv('aes-256-cbc', aesKeyBuffer, ivBuffer);
        let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
        decrypted += decipher.final('utf8');

        const payrollData = JSON.parse(decrypted);
        console.log("Datos de nómina descifrados:", payrollData);

        const { id, employee, salary } = payrollData;
        const encryptedSalary = CryptoUtils.encryptData(salary);

        await db.query(
            "UPDATE payrolls SET employee = ?, salary_iv = ?, salary_content = ? WHERE id = ?",
            [employee, encryptedSalary.iv, encryptedSalary.content, id]
        );

        console.log("Nómina actualizada en BD");

        res.json({ 
            success: true, 
            msg: "Nómina actualizada de forma segura",
            receivedData: payrollData 
        });
    } catch (e) { 
        console.error("Error en cifrado híbrido:", e);
        res.status(500).json({ 
            success: false, 
            error: "Fallo de seguridad: " + e.message
        }); 
    }
});


// PILAR 3: FIRMA DIGITAL
app.post('/api/sign', async (req, res) => {
    const { text } = req.body;
    const signature = CryptoUtils.signData(text, serverKeys.privateKey); // Firmar
    await db.query("INSERT INTO contracts (document_hash, digital_signature) VALUES (?, ?)", ["HASH_DOC", signature]);
    res.json({ success: true, signature: signature });
});

app.post('/api/verify', (req, res) => {
    const { text, signature } = req.body;
    const isValid = CryptoUtils.verifySignature(text, signature, serverKeys.publicKey); // Verificar
    res.json({ isValid });
});

// PILAR 4: CIFRADO HÍBRIDO 
app.get('/api/public-key', (req, res) => res.json({ publicKey: serverKeys.publicKey }));

app.post('/api/hybrid', (req, res) => {
    try {
        const { encryptedKey, encryptedData, iv } = req.body;

        const symmetricKey = crypto.privateDecrypt(
            { key: serverKeys.privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
            Buffer.from(encryptedKey, 'base64')
        );

        const decipher = crypto.createDecipheriv('aes-256-cbc', symmetricKey, Buffer.from(iv, 'hex'));
        let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
        decrypted += decipher.final('utf8');

        console.log("DATO RECIBIDO SEGURO:", decrypted);
        res.json({ success: true, receivedData: decrypted });
    } catch (e) { res.status(500).json({ success: false, error: "Fallo de seguridad" }); }
});

app.listen(process.env.PORT, () => console.log(`Sistema corriendo en http://localhost:${process.env.PORT}`));
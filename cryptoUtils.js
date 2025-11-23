const crypto = require('crypto');
require('dotenv').config();

const ALGORITHM = 'aes-256-cbc';
const MASTER_KEY = Buffer.from(process.env.MASTER_KEY);

const CryptoUtils = {
    // CIFRADO SIMÉTRICO 
    encryptData: (text) => {
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv(ALGORITHM, MASTER_KEY, iv);
        let encrypted = cipher.update(text, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        return { iv: iv.toString('hex'), content: encrypted };
    },

    decryptData: (encryptedObj) => {
        const iv = Buffer.from(encryptedObj.iv, 'hex');
        const decipher = crypto.createDecipheriv(ALGORITHM, MASTER_KEY, iv);
        let decrypted = decipher.update(encryptedObj.content, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    },


    // PILAR 3: FIRMA DIGITAL (RSA)
    generateKeyPair: () => {
        return crypto.generateKeyPairSync('rsa', {
            modulusLength: 2048,
            publicKeyEncoding: { type: 'spki', format: 'pem' },
            privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
        });
    },

    signData: (data, privateKey) => {
        const sign = crypto.createSign('SHA256');
        sign.update(data);
        sign.end();
        return sign.sign(privateKey, 'hex');
    },

    verifySignature: (data, signature, publicKey) => {
        const verify = crypto.createVerify('SHA256');
        verify.update(data);
        verify.end();
        return verify.verify(publicKey, signature, 'hex');
    }
};

module.exports = CryptoUtils;
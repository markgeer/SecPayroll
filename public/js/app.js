const API = 'http://localhost:3000/api';
let serverPublicKey = null;

const HybridCrypto = {
    serverPublicKey: null,
    
    // Inicializar y obtener llave pública del servidor
    async init() {
        try {
            const response = await fetch(`${API}/public-key`);
            const data = await response.json();
            serverPublicKey = data.publicKey;
            console.log(' Llave pública del servidor obtenida');
            return true;
        } catch (error) {
            console.error(' Error al obtener llave pública:', error);
            return false;
        }
    },

    async importPublicKey(pemKey) {
        const pemHeader = "-----BEGIN PUBLIC KEY-----";
        const pemFooter = "-----END PUBLIC KEY-----";
        const pemContents = pemKey.replace(pemHeader, "").replace(pemFooter, "").replace(/\s/g, "");
        const binaryDer = Uint8Array.from(atob(pemContents), c => c.charCodeAt(0));
        
        return await window.crypto.subtle.importKey(
            "spki",
            binaryDer.buffer,
            {
                name: "RSA-OAEP",
                hash: "SHA-256"
            },
            true,
            ["encrypt"]
        );
    },

    async generateAESKey() {
        const key = await window.crypto.subtle.generateKey(
            {
                name: "AES-CBC",
                length: 256
            },
            true,
            ["encrypt", "decrypt"]
        );
        
        const iv = window.crypto.getRandomValues(new Uint8Array(16));
        
        return { key, iv };
    },

    async encryptWithAES(data, aesKey) {
        const dataString = JSON.stringify(data);
        const encoder = new TextEncoder();
        const encodedData = encoder.encode(dataString);
        
        const encrypted = await window.crypto.subtle.encrypt(
            {
                name: "AES-CBC",
                iv: aesKey.iv
            },
            aesKey.key,
            encodedData
        );
        
        return Array.from(new Uint8Array(encrypted))
            .map(b => b.toString(16).padStart(2, '0'))
            .join('');
    },

    async encryptKeyWithRSA(aesKey) {
        if (!serverPublicKey) {
            throw new Error('Llave pública del servidor no disponible');
        }

        const publicKey = await this.importPublicKey(serverPublicKey);
        
        const rawKey = await window.crypto.subtle.exportKey("raw", aesKey.key);
        
        const encrypted = await window.crypto.subtle.encrypt(
            {
                name: "RSA-OAEP"
            },
            publicKey,
            rawKey
        );
        
        return btoa(String.fromCharCode(...new Uint8Array(encrypted)));
    },

    // Crear Sobre Digital completo
    async createDigitalEnvelope(payrollData) {
        try {
            if (!serverPublicKey) {
                await this.init();
            }

            console.log('Creando Sobre Digital...');
            console.log('Datos originales:', payrollData);

            const aesKey = await this.generateAESKey();
            console.log('Llave AES temporal generada');

            const encryptedData = await this.encryptWithAES(payrollData, aesKey);
            console.log('Datos cifrados con AES');

            const encryptedKey = await this.encryptKeyWithRSA(aesKey);
            console.log('Llave cifrada con RSA');

            const digitalEnvelope = {
                encryptedData: encryptedData,
                encryptedKey: encryptedKey,
                iv: Array.from(aesKey.iv).map(b => b.toString(16).padStart(2, '0')).join(''),
                timestamp: new Date().toISOString()
            };

            console.log('Sobre Digital creado exitosamente');
            return digitalEnvelope;

        } catch (error) {
            console.error('Error al crear Sobre Digital:', error);
            throw error;
        }
    }
};

// login
async function register() {
    const u = document.getElementById('u_name').value;
    const p = document.getElementById('u_pass').value;
    const res = await fetch(`${API}/register`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({username:u, password:p})});
    const data = await res.json();
    if(data.success) alert("Usuario registrado. Ahora inicia sesión.");
    else alert("Error: " + data.error);
}

async function login() {
    const u = document.getElementById('u_name').value;
    const p = document.getElementById('u_pass').value;
    const res = await fetch(`${API}/login`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({username:u, password:p})});
    const data = await res.json();
    if(data.success) window.location.href = 'dashboard.html';
    else alert("Credenciales incorrectas");
}

function logout() {
    window.location.href = 'index.html';
}

// NOMIN
async function savePayroll() {
    const e = document.getElementById('emp_name').value;
    const s = document.getElementById('emp_sal').value;
    
    if (!e || !s) {
        alert('Por favor completa todos los campos');
        return;
    }
    
    const res = await fetch(`${API}/payroll`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({employee:e, salary:s})});
    const data = await res.json();
    document.getElementById('status').innerText = data.success ? ' ' + data.msg : ' Error: ' + data.error;
    document.getElementById('status').style.color = data.success ? 'green' : 'red';
    
    // Limpiar campos si fue exitoso
    if (data.success) {
        document.getElementById('emp_name').value = '';
        document.getElementById('emp_sal').value = '';
    }
}

async function loadPayrolls() {
    try {
        const res = await fetch(`${API}/payrolls`);
        const data = await res.json();
        
        if (!data.success) {
            document.getElementById('payrollList').innerHTML = '<p style="color: red;"> Error al cargar nóminas</p>';
            return;
        }

        const listDiv = document.getElementById('payrollList');
        
        if (data.payrolls.length === 0) {
            listDiv.innerHTML = '<p style="color: #999;">No hay nóminas registradas</p>';
            return;
        }

        let html = '<table style="width: 100%; border-collapse: collapse;">';
        html += '<thead><tr style="background: #667eea; color: white;"><th style="padding: 10px;">ID</th><th>Empleado</th><th>Salario</th><th>Acción</th></tr></thead>';
        html += '<tbody>';
        
        data.payrolls.forEach(p => {
            html += `<tr style="border-bottom: 1px solid #eee;">
                <td style="padding: 8px; text-align: center;">${p.id}</td>
                <td style="padding: 8px;">${p.employee}</td>
                <td style="padding: 8px; text-align: right;">$${parseFloat(p.salary).toLocaleString()}</td>
                <td style="padding: 8px; text-align: center;">
                    <button onclick="selectPayroll(${p.id}, '${p.employee}', '${p.salary}')" 
                            style="background: var(--primary); color: white; border: none; padding: 5px 10px; border-radius: 5px; cursor: pointer;">
                        Editar
                    </button>
                </td>
            </tr>`;
        });
        
        html += '</tbody></table>';
        listDiv.innerHTML = html;
        
    } catch (error) {
        console.error('Error:', error);
        document.getElementById('payrollList').innerHTML = '<p style="color: red;"> Error de conexión</p>';
    }
}

//  nómina para editar
function selectPayroll(id, employee, salary) {
    document.getElementById('payroll_id').value = id;
    document.getElementById('edit_emp_name').value = employee;
    document.getElementById('edit_emp_sal').value = salary;
    
    document.getElementById('edit_emp_name').scrollIntoView({ behavior: 'smooth', block: 'center' });
    
    // Resaltar campos
    document.getElementById('edit_emp_name').style.background = '#ffffcc';
    document.getElementById('edit_emp_sal').style.background = '#ffffcc';
    
    setTimeout(() => {
        document.getElementById('edit_emp_name').style.background = '';
        document.getElementById('edit_emp_sal').style.background = '';
    }, 2000);
}

async function updatePayrollSecure() {
    try {
        const id = document.getElementById('payroll_id').value;
        const employee = document.getElementById('edit_emp_name').value;
        const salary = document.getElementById('edit_emp_sal').value;
        
        if (!id || !employee || !salary) {
            alert(' Por favor selecciona una nómina y completa todos los campos');
            return;
        }

        const statusDiv = document.getElementById('status');
        statusDiv.innerText = 'Procesando con cifrado híbrido...';
        statusDiv.style.color = '#667eea';

        // Preparar datos
        const payrollData = {
            id: parseInt(id),
            employee: employee,
            salary: salary.toString()
        };

        // Crear Sobre Digital
        const envelope = await HybridCrypto.createDigitalEnvelope(payrollData);

        console.log(' Enviando Sobre Digital al servidor...');

        // Enviar al servidor
        const response = await fetch(`${API}/payroll/edit-secure`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(envelope)
        });

        const result = await response.json();

        if (result.success) {
            statusDiv.innerText =  result.msg;
            statusDiv.style.color = 'green';
            
            console.log(' Respuesta del servidor:', result);
            
            setTimeout(() => loadPayrolls(), 1000);
            
            // Limpiar formulario
            document.getElementById('payroll_id').value = '';
            document.getElementById('edit_emp_name').value = '';
            document.getElementById('edit_emp_sal').value = '';
            
        } else {
            statusDiv.innerText = ' Error: ' + (result.error || 'Error desconocido');
            statusDiv.style.color = 'red';
        }

    } catch (error) {
        console.error(' Error:', error);
        document.getElementById('status').innerText = ' Error de comunicación: ' + error.message;
        document.getElementById('status').style.color = 'red';
    }
}


async function verifySecureConnection() {
    return await HybridCrypto.init();
}

//  FIRMA
let lastSignature = "";
async function signContract() {
    const txt = document.getElementById('contract').value;
    const res = await fetch(`${API}/sign`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({text:txt})});
    const data = await res.json();
    lastSignature = data.signature;
    document.getElementById('sig_display').innerText = "Firma generada: " + lastSignature.substring(0,30) + "...";
    document.getElementById('status').innerText = " Documento Firmado";
    document.getElementById('status').style.color = "green";
}

async function verifyContract() {
    const txt = document.getElementById('contract').value;
    const res = await fetch(`${API}/verify`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({text:txt, signature:lastSignature})});
    const data = await res.json();
    const status = document.getElementById('status');
    if(data.isValid) { 
        status.innerText = " DOCUMENTO AUTÉNTICO"; 
        status.style.color = "green"; 
    } else { 
        status.innerText = " DOCUMENTO ADULTERADO"; 
        status.style.color = "red"; 
    }
}

// HÍBRIDO 
function importKey(pem) {
    const binaryDerString = window.atob(pem.replace(/-----BEGIN PUBLIC KEY-----/g, "").replace(/-----END PUBLIC KEY-----/g, "").replace(/\n/g, ""));
    const binaryDer = new Uint8Array(binaryDerString.length);
    for (let i = 0; i < binaryDerString.length; i++) binaryDer[i] = binaryDerString.charCodeAt(i);
    return window.crypto.subtle.importKey("spki", binaryDer.buffer, { name: "RSA-OAEP", hash: "SHA-256" }, true, ["encrypt"]);
}

async function sendHybrid() {
    const txt = document.getElementById('secret').value;
    
    // Obtener Llave Pública Servidor
    const keyRes = await fetch(`${API}/public-key`);
    const { publicKey } = await keyRes.json();
    const serverKey = await importKey(publicKey);

    // Generar Llave AES 
    const aesKey = await window.crypto.subtle.generateKey({ name: "AES-CBC", length: 256 }, true, ["encrypt"]);
    const iv = window.crypto.getRandomValues(new Uint8Array(16));

    //Cifrar datos con AES
    const enc = new TextEncoder();
    const encryptedData = await window.crypto.subtle.encrypt({ name: "AES-CBC", iv: iv }, aesKey, enc.encode(txt));

    //Cifrar llave AES con RSA (Sobre Digital)
    const rawAes = await window.crypto.subtle.exportKey("raw", aesKey);
    const encryptedKey = await window.crypto.subtle.encrypt({ name: "RSA-OAEP" }, serverKey, rawAes);

    const payload = {
        encryptedKey: btoa(String.fromCharCode(...new Uint8Array(encryptedKey))),
        encryptedData: Array.from(new Uint8Array(encryptedData)).map(b => b.toString(16).padStart(2,'0')).join(''),
        iv: Array.from(iv).map(b => b.toString(16).padStart(2,'0')).join('')
    };

    const res = await fetch(`${API}/hybrid`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)});
    const data = await res.json();
    document.getElementById('status').innerText = " Servidor descifró: " + data.receivedData;
    document.getElementById('status').style.color = "green";
}
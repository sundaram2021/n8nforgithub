const ALGORITHM = 'AES-GCM';

export async function getEncryptionKey(): Promise<CryptoKey> {
    const keyHex = import.meta.env.VITE_ENCRYPTION_KEY;
    
    if (!keyHex || keyHex.length !== 64) {
        throw new Error('VITE_ENCRYPTION_KEY must be 64 hex characters (32 bytes)');
    }

    const keyBuffer = hexToBuffer(keyHex);
    
    return await crypto.subtle.importKey('raw',keyBuffer,{ name: ALGORITHM },false,['encrypt', 'decrypt']
);
}

function hexToBuffer(hex: string): ArrayBuffer {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
        bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
    }
    return bytes.buffer;
}

function bufferToHex(buffer: ArrayBuffer): string {
    return Array.from(new Uint8Array(buffer))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
}

function bufferToUtf8(buffer: ArrayBuffer): string {
    return new TextDecoder().decode(buffer);
}

export async function decryptToken(encryptedData: string): Promise<string> {
    try {
        const parts = encryptedData.split(':');
        if (parts.length !== 3) {
        throw new Error('Invalid encrypted data format');
        }

        const iv = hexToBuffer(parts[0]);
        const authTag = hexToBuffer(parts[1]);
        const encrypted = hexToBuffer(parts[2]);

        // Combine encrypted data and auth tag for Web Crypto API
        const ciphertext = new Uint8Array(encrypted.byteLength + authTag.byteLength);
        ciphertext.set(new Uint8Array(encrypted), 0);
        ciphertext.set(new Uint8Array(authTag), encrypted.byteLength);

        const key = await getEncryptionKey();

        const decrypted = await crypto.subtle.decrypt(
            {
                name: ALGORITHM,
                iv: new Uint8Array(iv),
            },
            key,
            ciphertext
        );

        return bufferToUtf8(decrypted);
    } catch (error) {
        console.error('Decryption error:', error);
        throw new Error('Failed to decrypt token. Please check your encryption key.');
    }
}

export async function encrypt(plaintext: string, key: CryptoKey): Promise<string> {
    try {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const data = new TextEncoder().encode(plaintext);
        
        const encryptedBuffer = await crypto.subtle.encrypt(
            {
                name: ALGORITHM,
                iv
            },
            key,
            data
        );
        
        // Separate ciphertext and auth tag (auth tag is 16 bytes)
        const ciphertextLength = encryptedBuffer.byteLength - 16;
        const ciphertext = encryptedBuffer.slice(0, ciphertextLength);
        const authTag = encryptedBuffer.slice(ciphertextLength);
        
        // Convert to hex
        const ivHex = bufferToHex(iv.buffer);
        const authTagHex = bufferToHex(authTag);
        const ciphertextHex = bufferToHex(ciphertext);
        
        return `${ivHex}:${authTagHex}:${ciphertextHex}`;
    } catch (error) {
        console.error('Encryption error:', error);
        throw new Error('Failed to encrypt data.');
    }
}
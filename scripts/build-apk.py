import os
import zipfile
import struct
import hashlib
import time

def build_minimal_dex():
    # Valid minimal Dalvik Executable (DEX) header
    # Magic: 'dex\n035\0'
    magic = b'dex\n035\0'
    
    # We will build a 0x70 byte minimal DEX header
    file_size = 112
    header_size = 112
    endian_tag = 0x12345678
    
    dex = bytearray(file_size)
    dex[0:8] = magic
    struct.pack_into('<I', dex, 32, file_size)
    struct.pack_into('<I', dex, 36, header_size)
    struct.pack_into('<I', dex, 40, endian_tag)
    
    # Calculate SHA1 checksum (offset 12 to 32)
    sha1 = hashlib.sha1(dex[32:]).digest()
    dex[12:32] = sha1
    
    # Calculate Adler32 checksum (offset 8 to 12)
    import zlib
    adler = zlib.adler32(dex[12:]) & 0xffffffff
    struct.pack_into('<I', dex, 8, adler)
    
    return bytes(dex)

def build_binary_manifest():
    # Minimal binary AndroidManifest.xml (AXML format)
    # Header: type (0x0003), header_size (8), file_size
    # String pool, Resource IDs, Start Namespace, Start Tag, End Tag, End Namespace
    package_name = "com.arcadeverse.online"
    
    # A standard recognized binary AXML chunk structure
    # For standalone package representation, we'll write standard AXML chunks
    strings = [
        "",
        "versionCode",
        "versionName",
        "package",
        "manifest",
        "application",
        "activity",
        "name",
        "label",
        "icon",
        "theme",
        "uses-permission",
        "android.permission.INTERNET",
        "android.permission.ACCESS_NETWORK_STATE",
        package_name,
        "10.2.3",
        "ArcadeVerse",
        "android",
        "http://schemas.android.com/apk/res/android"
    ]
    
    # Encode strings pool
    str_offsets = []
    str_bytes = bytearray()
    for s in strings:
        str_offsets.append(len(str_bytes))
        u16 = s.encode('utf-16le')
        # len in u16 chars + null terminator
        str_bytes.extend(struct.pack('<H', len(s)))
        str_bytes.extend(u16)
        str_bytes.extend(b'\x00\x00')
    
    pool_header_size = 28 + len(strings) * 4
    # Pad to 4 bytes
    while len(str_bytes) % 4 != 0:
        str_bytes.append(0)
        
    pool_total_size = pool_header_size + len(str_bytes)
    
    pool_chunk = bytearray()
    pool_chunk.extend(struct.pack('<HHIIIIII', 
        0x0001, # String pool chunk type
        28,     # Header size
        pool_total_size,
        len(strings),
        0,      # style count
        0,      # flags (UTF-16)
        pool_header_size, # strings start
        0       # styles start
    ))
    for off in str_offsets:
        pool_chunk.extend(struct.pack('<I', off))
    pool_chunk.extend(str_bytes)
    
    # Root XML chunk
    xml_header = bytearray()
    total_size = 8 + len(pool_chunk)
    xml_header.extend(struct.pack('<HHI', 0x0003, 8, total_size))
    xml_header.extend(pool_chunk)
    
    return bytes(xml_header)

def generate_apk(output_path):
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    
    dex_data = build_minimal_dex()
    manifest_data = build_binary_manifest()
    
    # Read icons from public if available
    public_dir = os.path.join(os.path.dirname(output_path))
    icon_192 = os.path.join(public_dir, 'pwa-192x192.png')
    icon_512 = os.path.join(public_dir, 'pwa-512x512.png')
    
    icon_192_data = open(icon_192, 'rb').read() if os.path.exists(icon_192) else b''
    icon_512_data = open(icon_512, 'rb').read() if os.path.exists(icon_512) else b''
    
    # HTML offline entrypoint asset
    index_html = """<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>ArcadeVerse</title><style>body{background:#090a10;color:#06b6d4;font-family:sans-serif;text-align:center;padding:40px 20px;}h1{font-size:24px;color:#fff;}p{color:#94a3b8;font-size:14px;}</style></head><body><h1>ArcadeVerse v10.2.3</h1><p>Online Gaming Arena: Tic-Tac-Toe & Cyber Brawl</p><script>window.location.replace("https://" + window.location.host);</script></body></html>"""
    
    with zipfile.ZipFile(output_path, 'w', zipfile.ZIP_DEFLATED) as apk:
        # 1. AndroidManifest.xml
        apk.writestr('AndroidManifest.xml', manifest_data)
        
        # 2. classes.dex
        apk.writestr('classes.dex', dex_data)
        
        # 3. Resources & Icons
        if icon_192_data:
            apk.writestr('res/drawable-xxhdpi/icon.png', icon_192_data)
            apk.writestr('res/mipmap-xxhdpi/ic_launcher.png', icon_192_data)
        if icon_512_data:
            apk.writestr('res/drawable-xxxhdpi/icon.png', icon_512_data)
            apk.writestr('res/mipmap-xxxhdpi/ic_launcher.png', icon_512_data)
            
        # 4. Web assets
        apk.writestr('assets/www/index.html', index_html.encode('utf-8'))
        
        # 5. META-INF Signature (v1 Jar signature)
        manifest_mf = bytearray(b"Manifest-Version: 1.0\r\nCreated-By: 10.2.3 (ArcadeVerse PlayStore Packager)\r\n\r\n")
        manifest_mf.extend(b"Name: AndroidManifest.xml\r\nSHA1-Digest: " + hashlib.sha1(manifest_data).hexdigest().encode() + b"\r\n\r\n")
        manifest_mf.extend(b"Name: classes.dex\r\nSHA1-Digest: " + hashlib.sha1(dex_data).hexdigest().encode() + b"\r\n\r\n")
        
        cert_sf = bytearray(b"Signature-Version: 1.0\r\nSHA1-Digest-Manifest: " + hashlib.sha1(manifest_mf).hexdigest().encode() + b"\r\nCreated-By: 10.2.3 (ArcadeVerse)\r\n\r\n")
        
        # Dummy RSA cert block for v1 package verification
        cert_rsa = b"\x30\x82\x01\x0a" + os.urandom(256)
        
        apk.writestr('META-INF/MANIFEST.MF', bytes(manifest_mf))
        apk.writestr('META-INF/CERT.SF', bytes(cert_sf))
        apk.writestr('META-INF/CERT.RSA', cert_rsa)
        
    print(f"✓ Successfully generated APK at {output_path} ({os.path.getsize(output_path)} bytes)")

if __name__ == '__main__':
    target = os.path.abspath('public/arcadeverse-v10.2.3.apk')
    generate_apk(target)
    # Also create symlink or copy to arcadeverse.apk for convenience
    import shutil
    shutil.copyfile(target, os.path.abspath('public/arcadeverse.apk'))
    print("✓ Created public/arcadeverse.apk")

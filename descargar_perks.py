import os
import zipfile
import requests

# 1. Consultar la API de Fandom de Dead by Daylight para obtener todos los títulos de la categoría "Perk_images"
print("🔍 Consultando la lista de perks en la wiki de Dead by Daylight...")
api_url = "https://deadbydaylight.fandom.com/api.php"
params = {
    "action": "query",
    "format": "json",
    "list": "categorymembers",
    "cmtitle": "Category:Perk_images",
    "cmlimit": "max"
}

headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Referer': 'https://deadbydaylight.fandom.com/'
}

response = requests.get(api_url, params=params, headers=headers)
data = response.json()

members = data.get("query", {}).get("categorymembers", [])
image_titles = [m["title"] for m in members if m["ns"] == 6] # Namespace 6 son archivos

print(f"✅ Se encontraron {len(image_titles)} archivos de perks.")

# 2. Obtener las URLs de descarga directa en lotes de 50
file_urls = {}
for i in range(0, len(image_titles), 50):
    batch = image_titles[i:i+50]
    ii_params = {
        "action": "query",
        "format": "json",
        "titles": "|".join(batch),
        "prop": "imageinfo",
        "iiprop": "url"
    }
    ii_res = requests.get(api_url, params=ii_params, headers=headers)
    ii_data = ii_res.json()
    pages = ii_data.get("query", {}).get("pages", {})
    
    for pid, page_info in pages.items():
        if "imageinfo" in page_info:
            url = page_info["imageinfo"][0]["url"]
            title = page_info["title"].replace("File:", "").replace("Archivo:", "")
            file_urls[title] = url

print(f"📥 Obtenidas {len(file_urls)} URLs de descarga directa. Iniciando descarga...")

# 3. Descargar las imágenes a una carpeta temporal 'temp_perks'
os.makedirs("temp_perks", exist_ok=True)
downloaded_files = []

for idx, (filename, url) in enumerate(file_urls.items(), 1):
    try:
        # Limpiar nombre de archivo para que sea compatible con Windows/Linux
        safe_filename = filename.replace("IconPerk_", "").replace(" ", "_").lower()
        if not safe_filename.endswith(".png"):
            safe_filename += ".png"
            
        file_path = os.path.join("temp_perks", safe_filename)
        
        img_res = requests.get(url, headers=headers, timeout=10)
        if img_res.status_code == 200:
            with open(file_path, "wb") as f:
                f.write(img_res.content)
            downloaded_files.append(file_path)
            print(f"[{idx}/{len(file_urls)}] Descargada: {safe_filename}")
    except Exception as e:
        print(f"❌ Error descargando {filename}:- {e}")

# 4. Comprimir todo en un archivo ZIP llamado 'perks_dbd.zip'
print("📦 Creando el archivo ZIP...")
zip_filename = "perks_dbd.zip"
with zipfile.ZipFile(zip_filename, 'w', zipfile.ZIP_DEFLATED) as zipf:
    for file in downloaded_files:
        zipf.write(file, os.path.basename(file))

print(f"🎉 ¡Listo! Archivo '{zip_filename}' generado con éxito con todas las perks.")
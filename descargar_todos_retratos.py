import os
import zipfile
import requests

print("🔍 Buscando todos los retratos reales directamente en la wiki de Dead by Daylight...")
api_url = "https://deadbydaylight.fandom.com/api.php"
headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Referer': 'https://deadbydaylight.fandom.com/'
}

# Obtener mediante paginación automática TODOS los archivos de la wiki que empiecen por "CharPortrait"
all_images = {}
apcontinue = None

while True:
    params = {
        "action": "query",
        "format": "json",
        "list": "allimages",
        "aiprefix": "CharPortrait",
        "ailimit": "max"
    }
    if apcontinue:
        params["apcontinue"] = apcontinue

    response = requests.get(api_url, params=params, headers=headers)
    data = response.json()
    
    for img in data.get("query", {}).get("allimages", []):
        name = img["name"]
        # Filtrar para excluir fondos de interfaz y quedarnos solo con rostros de personajes
        if not any(x in name.lower() for x in ["bg", "shadow", "role", "frame", "base"]):
            all_images[name] = img["url"]
            
    if "continue" in data and "apcontinue" in data["continue"]:
        apcontinue = data["continue"]["apcontinue"]
    else:
        break

print(f"✅ ¡Se encontraron {len(all_images)} retratos reales de personajes!")

os.makedirs("temp_portraits", exist_ok=True)
downloaded_files = []

for idx, (filename, url) in enumerate(all_images.items(), 1):
    try:
        # Limpiar el nombre de la wiki para dejarlo estandarizado (ej: sableward.png, leonskennedy.png)
        safe_filename = filename.replace("CharPortrait_", "").replace("CharPortrait", "").replace(" ", "_").lower()
        if not safe_filename.endswith(".png"):
            safe_filename += ".png"
            
        file_path = os.path.join("temp_portraits", safe_filename)
        
        img_res = requests.get(url, headers=headers, timeout=10)
        if img_res.status_code == 200:
            with open(file_path, "wb") as f:
                f.write(img_res.content)
            downloaded_files.append(file_path)
            print(f"[{idx}/{len(all_images)}] ✅ Descargado: {safe_filename}")
    except Exception as e:
        print(f"❌ Error con {filename}: {e}")

zip_filename = "killers_portraits_dbd.zip"
with zipfile.ZipFile(zip_filename, 'w', zipfile.ZIP_DEFLATED) as zipf:
    for file in downloaded_files:
        zipf.write(file, os.path.basename(file))

print(f"🎉 ¡Listo! Archivo '{zip_filename}' generado con éxito con todos los retratos.")
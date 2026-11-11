import os
import zipfile
import requests

print("🔍 Conectando con la API para extraer los retratos reales de personajes...")
api_url = "https://deadbydaylight.fandom.com/api.php"

headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Referer': 'https://deadbydaylight.fandom.com/'
}

# Consultar la lista general de imágenes filtrando específicamente por nombres de personajes jugables
all_image_titles = []
apcontinue = None

while True:
    params = {
        "action": "query",
        "format": "json",
        "list": "allimages",
        "aiprefix": "CharPortrait_", # Con barra baja estricta para evitar fondos
        "ailimit": "max"
    }
    if apcontinue:
        params["apcontinue"] = apcontinue

    response = requests.get(api_url, params=params, headers=headers)
    data = response.json()
    
    images = data.get("query", {}).get("allimages", [])
    for img in images:
        name = img["name"]
        # Excluir explícitamente cualquier archivo que sea de fondo o UI genérica
        if not any(x in name.lower() for x in ["bg", "shadow", "role", "frame", "base"]):
            all_image_titles.append(name)
        
    if "continue" in data and "apcontinue" in data["continue"]:
        apcontinue = data["continue"]["apcontinue"]
    else:
        break

print(f"✅ Se encontraron {len(all_image_titles)} retratos reales de personajes.")

# Obtener URLs en lotes de 50
file_urls = {}
for i in range(0, len(all_image_titles), 50):
    batch = all_image_titles[i:i+50]
    titles_param = "|".join([f"File:{title}" for title in batch])
    
    ii_params = {
        "action": "query",
        "format": "json",
        "titles": titles_param,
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

print(f"📥 Descargando los rostros oficiales...")
os.makedirs("temp_portraits", exist_ok=True)
downloaded_files = []

for idx, (filename, url) in enumerate(file_urls.items(), 1):
    try:
        # Limpiar el nombre para que coincida exactamente con lo que el bot busca (ej: sable_ward.png, the_trapper.png)
        safe_filename = filename.replace("CharPortrait_", "").replace("CharPortrait", "").replace(" ", "_").lower()
        if not safe_filename.endswith(".png"):
            safe_filename += ".png"
            
        file_path = os.path.join("temp_portraits", safe_filename)
        
        img_res = requests.get(url, headers=headers, timeout=10)
        if img_res.status_code == 200:
            with open(file_path, "wb") as f:
                f.write(img_res.content)
            downloaded_files.append(file_path)
            print(f"[{idx}/{len(file_urls)}] ✅ Retrato: {safe_filename}")
    except Exception as e:
        print(f"❌ Error con {filename}: {e}")

zip_filename = "killers_portraits_dbd.zip"
with zipfile.ZipFile(zip_filename, 'w', zipfile.ZIP_DEFLATED) as zipf:
    for file in downloaded_files:
        zipf.write(file, os.path.basename(file))

print(f"🎉 ¡Listo! Archivo '{zip_filename}' generado correctamente con los retratos de los personajes.")
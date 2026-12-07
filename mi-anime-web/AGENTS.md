# Reglas Autonomas de KronoAnime

1. Modo de trabajo: Ejecuta todas las tareas de inicio a fin de forma autonoma sin pedir confirmaciones intermedias ni detenerte entre pasos.
2. Estructura del proyecto:
   - Codigo fuente React + Vite: ~/mi-anime-web
   - Repositorio de produccion (GitHub Pages Jox-max/Mi-anime-app): ~/Mi-anime-app
3. Despliegue automatico obligatorio: Siempre que termines de modificar o agregar codigo en ~/mi-anime-web, ejecuta:
   cd ~/mi-anime-web && npm run build && cp -r dist/* ~/Mi-anime-app/ && cd ~/Mi-anime-app && git add . && git commit -m "Actualizacion autonoma KronoAnime" && git push origin main
4. Estandares de la app:
   - Manten el tema oscuro original y la marca unificada como KronoAnime.
   - Manten las temporadas y capitulos ordenados de forma ascendente (1, 2, 3...).
   - Respeta el pase VIP al integrar publicidad y manten oculto el boton Admin para usuarios normales.

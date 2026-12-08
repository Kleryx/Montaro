# Șablon: la pornire, serviciul `prometheus` înlocuiește variabilele cu domeniile din .env.
- targets:
    - https://@WEB_DOMAIN@
    - https://@API_DOMAIN@/api/v1/health
    - https://@TILES_DOMAIN@

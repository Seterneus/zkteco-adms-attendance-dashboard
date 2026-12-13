# ZIGTech ADMS gateway

Run on a dedicated host in the branch network or across a private VPN. Give the host a short DNS record reachable from the terminals. The domain and port configured on an ADMS terminal point here. Use the web application URL separately for ZIGTECH_URL.

1. Install Python 3.11+ and install gateway/requirements.txt in a virtual environment.
2. Register each terminal in ZIGTech and save its ingest key securely. Configure one JSON entry per terminal, keyed by serial, containing sourceIp (terminal IP), timezone (such as Asia/Riyadh), and token (the device ingest key).
3. Set ZIGTECH_DEVICES_FILE to the protected JSON path, ZIGTECH_URL to the HTTPS web app, ZIGTECH_QUEUE to a persistent SQLite path, ZIGTECH_BIND to the branch interface, and ZIGTECH_PORT to the selected port.
4. Run python gateway/adms.py under a service supervisor and restrict inbound access to trusted terminal networks. Configure the terminal with the gateway hostname and port.

A terminal IP is checked against the configured serial. Acknowledged batches are stored on disk before delivery. Failed batches remain queued. When the application reports unknown employees, fix their employee codes in ZIGTech so the batch can clear. The app deduplicates repeat deliveries. This service handles ADMS attendance records; Hikvision ISUP requires its native SDK adapter and is outside this gateway.

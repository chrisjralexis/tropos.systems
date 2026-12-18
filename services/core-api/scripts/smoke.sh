#!/usr/bin/env bash
# Manual end-to-end smoke test against a running API (default localhost:4000).
set -euo pipefail
B=${API:-http://localhost:4000}
j() { node -e "$1" ; }
echo "readyz: $(curl -s $B/readyz)"
curl -s $B/v1/sites | j 'const d=JSON.parse(require("fs").readFileSync(0));console.log("anonymous sites:",d.data.length,"restricted visible:",d.data.filter(s=>s.access==="restricted").length)'
TOK=$(curl -s -XPOST $B/v1/auth/dev-login -H 'content-type: application/json' -d '{"email":"driver.demo@example.invalid"}' | j 'console.log(JSON.parse(require("fs").readFileSync(0)).token)')
curl -s $B/v1/vehicles -H "authorization: Bearer $TOK" | j 'const d=JSON.parse(require("fs").readFileSync(0));for(const v of d.data)console.log(" vehicle",v.model,"soc=",v.soc.value,v.soc.quality,"linked=",v.telematics.linked)'
KEY="smoke-$(date +%s)"
S=$(curl -s -XPOST $B/v1/sessions -H "authorization: Bearer $TOK" -H 'content-type: application/json' -d "{\"siteId\":\"reap-grand-anse\",\"connectorNo\":1,\"vehicleId\":\"veh_kona\",\"idempotencyKey\":\"$KEY\"}")
SID=$(echo "$S" | j 'const d=JSON.parse(require("fs").readFileSync(0));console.error(" start ->",d.state||JSON.stringify(d));console.log(d.id)')
sleep 6
curl -s $B/v1/sessions/$SID -H "authorization: Bearer $TOK" | j 'const d=JSON.parse(require("fs").readFileSync(0));console.log(" poll  ->",d.state,"kWh",d.energyKwh.value,"kW",d.powerKw.value)'
sleep 2
curl -s -XPOST $B/v1/sessions/$SID/stop -H "authorization: Bearer $TOK" | j 'const d=JSON.parse(require("fs").readFileSync(0));console.log(" stop  ->",d.state,"kWh",d.energyKwh.value,"gross",d.price&&d.price.gross.amountMinor,"tax",d.price&&d.price.tax.amountMinor)'
curl -s $B/v1/wallet -H "authorization: Bearer $TOK" | j 'const d=JSON.parse(require("fs").readFileSync(0));console.log(" wallet balance (minor):",d.balance.amountMinor)'

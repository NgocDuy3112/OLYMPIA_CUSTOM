#!/bin/sh
set -eu

cat > /tmp/livekit.yaml <<EOF
port: 7880
keys:
  ${LIVEKIT_API_KEY}: ${LIVEKIT_API_SECRET}
redis:
  address: redis:6379
rtc:
  # The IP LiveKit advertises as its ICE candidate. 127.0.0.1 only works when the
  # browser sits on this same box (local dev); on a server every remote client would
  # send media to its own loopback — set LIVEKIT_NODE_IP to the VPS public IP.
  node_ip: ${LIVEKIT_NODE_IP:-127.0.0.1}
  udp_port: 7882
  tcp_port: 7881
EOF

exec /livekit-server --config /tmp/livekit.yaml

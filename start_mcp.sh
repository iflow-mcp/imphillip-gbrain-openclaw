#!/bin/bash
export GBRAIN_DB=/tmp/test_brain_mcp.db
cd /app/auto-mcp-upload/data/27291
exec node dist/cli.js serve
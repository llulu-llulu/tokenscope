import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createServer } from './server.ts'

// Reserve stdout exclusively for the JSON-RPC transport.
await createServer().connect(new StdioServerTransport())

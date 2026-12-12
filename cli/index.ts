import { printable, runCommand } from './command'

try {
  const { stdout, status } = await runCommand(process.argv.slice(2), process.stdin, process.stdin.isTTY)
  console.log(stdout)
  process.exitCode = status
} catch (error) {
  console.error(`TokenScope · ${printable(error instanceof Error ? error.message : String(error))}`)
  process.exitCode = 1
}

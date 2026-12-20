import { join } from 'node:path'

// Detection and launch must agree, including in an unpacked development tree.
type StudioHost = {
  cwd(): string
  resourcesPath?: string
  defaultApp?: boolean
}

export function studioExecutable(host: StudioHost = process): string {
  return host.resourcesPath && !host.defaultApp
    ? join(host.resourcesPath, 'bin', 'studio-local')
    : join(host.cwd(), 'resources/darwin/bin/studio-local')
}

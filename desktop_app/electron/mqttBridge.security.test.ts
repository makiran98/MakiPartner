import { describe, expect, it } from 'vitest'
import mqttBridge from './mqttBridge.cjs'

describe('MQTT file transfer security policy', () => {
  it.each([
    'fs_list_dir', 'fs_list_subdir', 'fs_list',
    'fs_download_file', 'fs_download_request', 'fs_download_retry_chunks',
    'fs_upload_file', 'fs_upload_start', 'fs_upload_chunk',
    'fs_upload_complete', 'fs_action',
  ])('blocks legacy MQTT file operation %s', (type) => {
    expect(mqttBridge.isMqttFileOperationDisabled(type)).toBe(true)
  })

  it.each(['auth', 'db_sync_request', 'db_mutation', 'chat_message', 'ping', 'webrtc_signal'])(
    'does not classify non-file operation %s as a file transfer',
    (type) => {
      expect(mqttBridge.isMqttFileOperationDisabled(type)).toBe(false)
    }
  )
})

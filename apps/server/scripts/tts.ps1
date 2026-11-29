# Speaks each line of a manifest to a 16 kHz, 16-bit mono WAV (the format G2 streams) with Windows' built-in voices.
# Usage: powershell -NoProfile -File tts.ps1 manifest.json
# manifest.json: [{ "text": "...", "voice": "Microsoft Zira Desktop", "rate": 0, "out": "C:\\...\\001.wav" }, ...]
param([string]$Manifest)
Add-Type -AssemblyName System.Speech
$items = Get-Content -Raw -Encoding UTF8 $Manifest | ConvertFrom-Json
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
foreach ($it in $items) {
  $synth.SelectVoice($it.voice)
  $synth.Rate = [int]$it.rate
  $synth.SetOutputToWaveFile($it.out, $fmt)
  $synth.Speak($it.text)
  $synth.SetOutputToNull()
}
$synth.Dispose()
Write-Output ("spoke " + $items.Count + " lines")

# Sello del archivo guardado. La lectura mantiene un único flujo y no permite escritores concurrentes.
function Get-ModelArtifact([string]$Path){
 $stream=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
 $algorithm=[Security.Cryptography.SHA256]::Create()
 try{$size=$stream.Length;$hash=[Convert]::ToHexString($algorithm.ComputeHash($stream)).ToLowerInvariant();[pscustomobject]@{file=(Split-Path -Leaf $Path);sha256=$hash;size=$size}}
 finally{$algorithm.Dispose();$stream.Dispose()}
}

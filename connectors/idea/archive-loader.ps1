Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Reflection;
using System.Runtime.Loader;
public sealed class NexoIdeaMetadata : AssemblyLoadContext {
 private readonly string directory;
 public NexoIdeaMetadata(string path) : base(true) { directory=path; }
 protected override Assembly Load(AssemblyName name) {
  string candidate=Path.Combine(directory,name.Name+".dll");
  return File.Exists(candidate) ? LoadFromAssemblyPath(candidate) : null;
 }
 protected override IntPtr LoadUnmanagedDll(string name) {
  string file=name.EndsWith(".dll",StringComparison.OrdinalIgnoreCase)?name:name+".dll";
  foreach(string root in new [] { directory, Path.Combine(directory,"runtimes","win-x64","native") }) {
   string candidate=Path.Combine(root,file);
   if(File.Exists(candidate)) return LoadUnmanagedDllFromPath(candidate);
  }
  return IntPtr.Zero;
 }
}
'@

$folder=(Resolve-Path -LiteralPath $IdeaDir).Path
$ctx=[NexoIdeaMetadata]::new($folder)
function Read-Assembly([string]$file) {
 $ctx.LoadFromAssemblyPath((Join-Path $folder $file))
}

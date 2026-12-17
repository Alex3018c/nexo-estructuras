# Contornos de referencia en planta, sin sección ni rigidez adicional.
function Add-SafeSupports {
 if($soil){Set-FoundationProperties}
 foreach($f in $footings){
  $point=''
  Assert-SafeCode ($sap.PointObj.AddCartesian($f.x,$f.y,$f.z,[ref]$point,$f.base,'Global',$false,0)) "Crear apoyo $($f.base)"
  $f.point=$point
 }
 foreach($f in $footings){
  foreach($outline in $f.outlines){
   $area=''
   [double[]]$xs=$outline.xs.Clone()
   [double[]]$ys=$outline.ys.Clone()
   [double[]]$zs=@($f.z,$f.z,$f.z,$f.z)
   Assert-SafeCode ($sap.AreaObj.AddByCoord(4,[ref]$xs,[ref]$ys,[ref]$zs,[ref]$area,$outline.property,$outline.name,'Global')) "Contorno $($outline.name)"
   if($outline.property -eq 'NX_ZAPATA'){
    Assert-SafeCode ($sap.AreaObj.SetSpringAssignment($area,'NX_KZ',[SAFEv1.eItemType]::Objects)) "Asignar balasto $area"
   }
   if($area -cne $outline.name){throw "SAFE cambió el identificador $($outline.name) por $area."}
  }
 }
}
function Test-SafeSupports {
 $expected=0
 foreach($f in $footings){$expected+=$f.outlines.Count}
 if($areas.Count -ne $expected -or @($footings.point | Sort-Object -Unique).Count -ne $footings.Count){throw 'Inventario de apoyos o contornos distinto.'}
 foreach($f in $footings){
  $center=Read-SafePoint $f.point
  foreach($axis in 'x','y','z'){
   if([Math]::Abs($center[$axis]-$f[$axis]) -gt $tolerance){throw "Coordenada $axis distinta en $($f.base)."}
  }
  $shapes=@(foreach($outline in $f.outlines){
   $name=$outline.name
   $property=''
   Assert-SafeCode ($sap.AreaObj.GetProperty($name,[ref]$property)) "Propiedad $name"
   if($property -ne $outline.property){throw "Sección no prevista en $name ($property)."}
   $n=0;[string[]]$ids=@()
   Assert-SafeCode ($sap.AreaObj.GetPoints($name,[ref]$n,[ref]$ids)) "Vértices $name"
   $vertices=@(foreach($id in $ids){Read-SafePoint $id})
   if($n -ne 4){throw "Contorno distinto en $name."}
   foreach($i in 0..3){
    $hits=@($vertices | Where-Object {
     [Math]::Abs($_.x-$outline.xs[$i]) -le $tolerance -and [Math]::Abs($_.y-$outline.ys[$i]) -le $tolerance -and [Math]::Abs($_.z-$f.z) -le $tolerance
    })
    if($hits.Count -ne 1){throw "Vértice distinto en $name."}
   }
   $section=if($property -eq 'NX_ZAPATA'){Read-Foundation $name}
   [ordered]@{name=$name;vertices=$vertices;property=$property;section=$section}
  })
  [ordered]@{base=$f.base;center=$center;outlines=$shapes}
 }
}
function Get-SafeSupports {
 $index=0
 foreach($entry in $transfer.supports){
  $index++
  $area="NX_Z_$index"
  $shapes=@(
   if($soil){
    $d=$entry.footing.side/2
    $l=$entry.x-$d;$r=$entry.x+$d;$b=$entry.y-$d;$t=$entry.y+$d
    @{name=$area;property='NX_ZAPATA';xs=@($l,$r,$r,$l);ys=@($b,$b,$t,$t)}
   }
   if($entry.detail -or $soil){
   foreach($kind in 'pedestal','plate'){
    if(!$entry.detail -and $kind -eq 'plate'){continue}
    $shape=if($entry.detail){$entry.detail.$kind}else{$entry.footing.pedestal}
    $tag=if($kind -eq 'pedestal'){'PED_H'+($shape.height*1000)}else{'BP1_T'+($shape.thickness*1000)}
    $dx=$shape.depth/2;$dy=$shape.width/2
    $l=$entry.x-$dx;$r=$entry.x+$dx;$b=$entry.y-$dy;$t=$entry.y+$dy
    @{name="NX_${index}_$tag";property='None';xs=@($l,$r,$r,$l);ys=@($b,$b,$t,$t)}
   }
  })
  @{area=$area;base=$entry.base;x=$entry.x;y=$entry.y;z=$entry.z;outlines=$shapes;point=''}
 }
}

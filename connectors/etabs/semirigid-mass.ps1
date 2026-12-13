function Get-SemirigidMassWeights($nodes,[int]$axis,[double]$shift){
 $total=0.0;$x=$y=0.0
 foreach($node in $nodes){$total+=$node.mass;$x+=$node.mass*$node.x;$y+=$node.mass*$node.y}
 if($total -le 0){throw 'El diafragma requiere masa distribuida positiva.'}
 $x/=$total;$y/=$total
 $xx=$yy=$xy=0.0
 foreach($node in $nodes){
  $u=$node.x-$x;$v=$node.y-$y
  $xx+=$node.mass*$u*$u/$total;$yy+=$node.mass*$v*$v/$total;$xy+=$node.mass*$u*$v/$total
 }
 $det=$xx*$yy-$xy*$xy
 if($det -le 1e-10){throw 'La malla de masas debe abarcar ambas direcciones.'}
 $dx=if($axis -eq 0){0.0}else{$shift}
 $dy=if($axis -eq 0){$shift}else{0.0}
 $kx=($yy*$dx-$xy*$dy)/$det;$ky=($xx*$dy-$xy*$dx)/$det
 $result=@{}
 foreach($node in $nodes){
  $m=$node.mass*(1+$kx*($node.x-$x)+$ky*($node.y-$y))
  if(![double]::IsFinite($m) -or $m -le 0 -or $result.ContainsKey($node.point)){throw 'La redistribución requiere nudos únicos y masas positivas.'}
  $result[$node.point]=$m
 }
 return $result
}

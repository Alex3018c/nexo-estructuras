# Corrección de masa por piso. Conserva masa total e inercia polar central
# además de los dos primeros momentos. No altera patrones gravitatorios.
function Get-BuildingRedistribution($nodes,$m,$dx,$dy){
 $span=0.0
 foreach($p in $nodes){$span=[Math]::Max($span,[Math]::Max([Math]::Abs($p.x-$m.x),[Math]::Abs($p.y-$m.y)))}
 if($span -le 0){return}
 $x=$dx/$span;$y=$dy/$span
 $b=@(0,$x,$y,($x*$x+$y*$y))
 $columns=@(foreach($p in $nodes){
  $u=($p.x-$m.x)/$span;$v=($p.y-$m.y)/$span
  ,@(1.0,$u,$v,($u*$u+$v*$v))
 })
 $matrix=@(foreach($i in 0..3){
  $row=@(foreach($j in 0..3){
   $sum=0.0
   foreach($a in $columns){$sum+=$a[$i]*$a[$j]}
   $sum
  })
  ,($row+@($b[$i]))
 })
 foreach($i in 0..3){
  $pivot=$matrix[$i][$i]
  if($pivot -lt 1e-9){return}
  foreach($k in $i..4){$matrix[$i][$k]/=$pivot}
  foreach($j in 0..3){
   if($j -eq $i){continue}
   $f=$matrix[$j][$i]
   foreach($k in $i..4){$matrix[$j][$k]-=$f*$matrix[$i][$k]}
  }
 }
 $loads=@{}
 for($j=0;$j -lt $nodes.Count;$j++){
  $v=0.0
  foreach($i in 0..3){$v+=$columns[$j][$i]*$matrix[$i][4]}
  $loads[$nodes[$j].point]=$m.mass*$v
 }
 return $loads
}

function New-BuildingAx($cfg){
 $centers=@(Read-NecMassPoints $sap 'NEXO_MASA_CENTRO' | Where-Object diaphragm)
 $generated=[Collections.Generic.HashSet[string]]::new()
 foreach($m in $centers){$null=$generated.Add($m.point)}
 $nodes=Get-NecAxCandidates $sap $centers $generated @($pointNames.Values)
 $variants=@()
 foreach($c in $cfg.cases[2..5]){
  $edges=Read-NecAxEdges $sap $c $nodes $true
  $loads=@{}
  foreach($m in $centers){
   $e=$edges[$m.story]
   $ax=[Math]::Clamp([Math]::Pow($e.maximum/(1.2*$e.average),2),1.0,3.0)
   if($ax -le 1.000001){continue}
   $delta=($ax-1)*$e.span
   $part=Get-BuildingRedistribution $nodes["$($m.story)|$($m.diaphragm)"] $m ($delta*$c.shift[0]) ($delta*$c.shift[1])
   if(!$part){return}
   foreach($key in $part.Keys){$loads[$key]=$part[$key]}
  }
  $variants+=@{case=$c;loads=$loads}
 }
 if(!@($variants|Where-Object {$_.loads.Count}).Count){return}
 $variants
}

function Set-BuildingAx($cfg,$variants){
 foreach($v in $variants){
  $c=$v.case;$suffix='AX_'+$c.suffix
  $terms=@($cfg.weight)
  if($v.loads.Count){
   $pattern='NEXO_'+$suffix
   Check ($sap.LoadPatterns.Add($pattern,[ETABSv1.eLoadPatternType]::Other,0.0,$false)) CreateRedistribution
   foreach($point in $v.loads.Keys){
    [double[]]$force=@(0,0,(-9.80665*$v.loads[$point]),0,0,0)
    Check ($sap.PointObj.SetLoadForce($point,$pattern,[ref]$force,$true,'Global',[ETABSv1.eItemType]::Objects)) AssignRedistribution
   }
   $terms+=@{pattern=$pattern;factor=1}
  }
  $ini=Add-NecInitialCase $sap @{weight=$terms;gravity=$cfg.gravity} $suffix $c.shift[0] $c.shift[1]
  New-NecModalCase $sap "NEXO_MODAL_$suffix" $ini $cfg.modes
  foreach($name in $ini,"NEXO_MODAL_$suffix"){Check ($sap.Analyze.SetRunCaseFlag($name,$true,$false)) EnableAx}
 }
 Set-NexoSpectralCases $sap $cfg.review.axCases $cfg.spectrum 'NEXO_SA_HORIZONTAL' $cfg.scale
 Add-NecDirectionalCombinations $sap 'AX_'
}

function Read-BuildingAx($cfg,$adj){
 $cases=$cfg.review.axCases
 Confirm-NexoSpectralCases $sap $cases $cfg.spectrum 'NEXO_SA_HORIZONTAL' $cfg.scale -Adjustments $adj
 $masses=@(Read-NecMassPoints $sap 'NEXO_MASA_CENTRO' | Where-Object diaphragm)
 $rows=@(foreach($c in $cases){
  $actual=@(Read-NecMassPoints $sap "NEXO_MASA_$($c.suffix)"|Where-Object diaphragm)
  $participation=@(Read-NecShiftParticipation $sap $c.modal $cfg.spectrum.t0)
  foreach($m in $masses){
   $a=@($actual|Where-Object story -CEQ $m.story)
   if($a.Count -ne 1){throw 'Centro Ax ambiguo.'}
   [ordered]@{name=$c.name;story=$m.story;dx=$a[0].x-$m.x;dy=$a[0].y-$m.y;mass=$a[0].mass;inertia=$a[0].inertia;original=$m.inertia;participation=$participation}
  }
 })
 $gravity=@(Read-NecGravity $sap @($cases|ForEach-Object {"NEXO_INICIAL_$($_.suffix)"}))
 [ordered]@{rows=$rows;gravity=$gravity;adjustments=$adj;cases=@(Read-NexoSpectralOutputs $sap $cases);directional=@(Read-NecDirectionalDrifts $sap 'AX_')}
}

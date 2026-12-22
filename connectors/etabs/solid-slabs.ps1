function Read-SolidSection($Definition) {
  $type = [ETABSv1.eSlabType]::Slab
  $shell = [ETABSv1.eShellType]::ShellThin
  $material = ''
  $thickness = 0.0
  $color = 0
  $notes = ''
  $guid = ''
  Check ($sap.PropArea.GetSlab($Definition.id,[ref]$type,[ref]$shell,[ref]$material,[ref]$thickness,[ref]$color,[ref]$notes,[ref]$guid)) 'Floor.GetSlab'
  Same 'Floor.slabType' $type 'Slab'
  Same 'Floor.shellType' $shell 'ShellThin'
  Same 'Floor.material' $material $Definition.material
  Near 'Floor.thickness' $thickness $Definition.parameters.thickness
  [double[]]$modifiers = @()
  Check ($sap.PropArea.GetModifiers($Definition.id,[ref]$modifiers)) 'Floor.GetSectionModifiers'
  Near 'Floor.sectionModifierCount' $modifiers.Count 10 0
  foreach($value in $modifiers){Near 'Floor.sectionModifier' $value 1 0}
  [pscustomobject]@{id=$Definition.id;type='solid_two_way';shell='ShellThin';material=$material;thickness=$thickness;parameters=@{thickness=$thickness};modifiers=$modifiers}
}

function Read-ShellPoint([string]$Name) {
  $x=0.0; $y=0.0; $z=0.0
  Check ($sap.PointElm.GetCoordCartesian($Name,[ref]$x,[ref]$y,[ref]$z,'Global')) 'Shell.PointCoordinate'
  AssertFinite @($x,$y,$z)
  return ,@($x,$y,$z)
}

function Read-MeshTable([string]$Table,[string[]]$Columns) {
  $count=0; $version=0; [string[]]$requested=@(); [string[]]$fields=@(); [string[]]$values=@()
  Check ($sap.DatabaseTables.GetTableForDisplayArray($Table,[ref]$requested,'',[ref]$version,[ref]$fields,[ref]$count,[ref]$values)) "Shell.$Table"
  if($count -lt 1 -or $values.Count -ne $count*$fields.Count){throw "Tabla de malla incompleta: $Table."}
  $indices=foreach($column in $Columns){
    $index=[Array]::IndexOf($fields,$column)
    if($index -lt 0){throw "Falta $column en $Table."}
    $index
  }
  for($i=0;$i -lt $count;$i++){
    $row=@{}
    for($j=0;$j -lt $Columns.Count;$j++){$row[$Columns[$j]]=$values[$i*$fields.Count+$indices[$j]]}
    $row
  }
}

function Confirm-ShellMesh([int]$MaximumElements=1500) {
  $total=0
  $tolerance=1e-7
  # Los métodos Obj.GetElm no enumeran todos los elementos automallados de ETABS.
  $areas=@(Read-MeshTable 'Objects and Elements - Areas' @('ObjName','ElmName','ElmJt1','ElmJt2','ElmJt3','ElmJt4'))
  $frames=@(Read-MeshTable 'Objects and Elements - Frames' @('ObjName','ElmJtI','ElmJtJ'))
  $beamPoints=@{}
  foreach($frame in $frames){
    if(!$beamPoints.ContainsKey($frame.ObjName)){$beamPoints[$frame.ObjName]=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)}
    [void]$beamPoints[$frame.ObjName].Add($frame.ElmJtI); [void]$beamPoints[$frame.ObjName].Add($frame.ElmJtJ)
  }
  foreach($panel in $plan.floorSystem.panels){
    if($panel.PSObject.Properties.Name -notcontains 'edgeFrames'){continue}
    $rows=@($areas | Where-Object {$_.ObjName -ceq $areaNames[$panel.id]} | Sort-Object {$_.ElmName})
    $count=$rows.Count
    $total+=$count
    if($count -lt 2 -or $total -gt $MaximumElements){throw "Malla vacía, indivisa o fuera del límite de $MaximumElements elementos en $($panel.id). Elementos en el paño: $count."}
    $points=[ordered]@{}; $edges=@{}; $area=0.0; $maxSide=0.0
    $cells=[ordered]@{}
    $axes=$null
    $minX,$maxX,$minY,$maxY=$panel.bounds
    foreach($row in $rows){
      $name=$row.ElmName
      $vertices=@($row.ElmJt1,$row.ElmJt2,$row.ElmJt3,$row.ElmJt4)
      [double[]]$matrix=@()
      Check ($sap.AreaElm.GetTransformationMatrix($name,[ref]$matrix)) 'Shell.GetAxesMatrix'
      if($matrix.Count -ne 9 -or $vertices -contains '' -or @($vertices | Select-Object -Unique).Count -ne 4 -or $cells.Contains($name)){throw "Malla cuadrilateral no válida en $($panel.id)."}
      AssertFinite $matrix
      if($null -eq $axes){$axes=$matrix}
      for($axis=0;$axis -lt 9;$axis++){if([Math]::Abs($matrix[$axis]-$axes[$axis]) -gt $tolerance){throw 'Ejes inconsistentes entre elementos de una losa.'}}
      $cells[$name]=$vertices
      foreach($vertex in $vertices){
        if(!$points.Contains($vertex)){
          $position=Read-ShellPoint $vertex
          $x,$y,$z=$position
          if([Math]::Abs($z-$panel.z) -gt $tolerance -or $x -lt $minX-$tolerance -or $x -gt $maxX+$tolerance -or $y -lt $minY-$tolerance -or $y -gt $maxY+$tolerance){throw "Nodo de malla fuera del paño $($panel.id)."}
          $points[$vertex]=$position
        }
      }
      $signedArea=0.0
      for($i=0;$i -lt 4;$i++){
        $a=$vertices[$i]; $b=$vertices[($i+1)%4]; $u=$points[$a]; $v=$points[$b]
        $dx=[Math]::Abs($v[0]-$u[0]); $dy=[Math]::Abs($v[1]-$u[1])
        if(($dx -le $tolerance) -eq ($dy -le $tolerance)){throw 'Lado fuera de la malla rectangular de losa.'}
        $maxSide=[Math]::Max($maxSide,[Math]::Max($dx,$dy))
        $signedArea+=($u[0]-$minX)*($v[1]-$minY)-($u[1]-$minY)*($v[0]-$minX)
        $edgeKey=(@($a,$b) | Sort-Object) -join '|'
        if(!$edges.ContainsKey($edgeKey)){$edges[$edgeKey]=@{nodes=@($a,$b);count=0}}
        $edges[$edgeKey].count++
      }
      if([Math]::Abs($signedArea) -le 1e-12){throw 'Elemento de losa con área nula.'}
      $area+=[Math]::Abs($signedArea)/2
    }
    $boundaryEdges=0
    foreach($edge in $edges.Values){
      if($edge.count -eq 2){continue}
      if($edge.count -ne 1){throw 'La malla de losa contiene una arista no conforme.'}
      $a,$b=$edge.nodes; $ax,$ay,$az=$points[$a]; $bx,$by,$bz=$points[$b]
      $side=$null
      if([Math]::Abs($ay-$minY) -le $tolerance -and [Math]::Abs($by-$minY) -le $tolerance){$side=0}
      elseif([Math]::Abs($ax-$maxX) -le $tolerance -and [Math]::Abs($bx-$maxX) -le $tolerance){$side=1}
      elseif([Math]::Abs($ay-$maxY) -le $tolerance -and [Math]::Abs($by-$maxY) -le $tolerance){$side=2}
      elseif([Math]::Abs($ax-$minX) -le $tolerance -and [Math]::Abs($bx-$minX) -le $tolerance){$side=3}
      if($null -eq $side){throw "Arista abierta dentro del paño $($panel.id)."}
      $frame=$panel.edgeFrames[$side];$beam=$beamPoints[$frameNames[$frame]]
      if(!$beam -or !$beam.Contains($a) -or !$beam.Contains($b)){throw "El paño $($panel.id) y la viga $frame no comparten los nodos de análisis del borde."}
      $boundaryEdges++
    }
    Near "Shell.$($panel.id).meshArea" $area $panel.area ([Math]::Max(1e-7,$panel.area*1e-8))
    [pscustomobject]@{panel=$panel.id;elements=$count;points=$points;cells=$cells;area=$area;boundaryEdges=$boundaryEdges;maxSide=$maxSide;axes=$axes}
  }
}

function Add-ShellExtrema($Extrema,[string]$Key,[double]$Value,[string]$Point,$Position,[string]$Element='') {
  $row=[pscustomobject]@{value=$Value;point=$Point;position=$Position;element=$Element}
  $range=$Extrema[$Key]
  if($null -eq $range.min -or $Value -lt $range.min.value){$range.min=$row}
  if($null -eq $range.max -or $Value -gt $range.max.value){$range.max=$row}
}

function Read-ShellResults($Mesh,[string]$Case,[string]$Step,[double]$StepNumber,$Samples) {
  foreach($panel in $Mesh){
    $count=0
    [string[]]$object=@(); [string[]]$elm=@(); [string[]]$point=@(); [string[]]$lc=@(); [string[]]$stepType=@(); [double[]]$stepNum=@()
    [double[]]$f11=@(); [double[]]$f22=@(); [double[]]$f12=@(); [double[]]$fMax=@(); [double[]]$fMin=@(); [double[]]$fAngle=@(); [double[]]$fVM=@()
    [double[]]$m11=@(); [double[]]$m22=@(); [double[]]$m12=@(); [double[]]$mMax=@(); [double[]]$mMin=@(); [double[]]$mAngle=@()
    [double[]]$v13=@(); [double[]]$v23=@(); [double[]]$vMax=@(); [double[]]$vAngle=@()
    $name=$areaNames[$panel.panel]
    Check ($sap.Results.AreaForceShell($name,[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$count,[ref]$object,[ref]$elm,[ref]$point,[ref]$lc,[ref]$stepType,[ref]$stepNum,[ref]$f11,[ref]$f22,[ref]$f12,[ref]$fMax,[ref]$fMin,[ref]$fAngle,[ref]$fVM,[ref]$m11,[ref]$m22,[ref]$m12,[ref]$mMax,[ref]$mMin,[ref]$mAngle,[ref]$v13,[ref]$v23,[ref]$vMax,[ref]$vAngle)) 'Shell.AreaForce'
    Near 'Shell.forceSampleCount' $count ($panel.elements*4) 0
    $moments=[Collections.Generic.List[object]]::new()
    $extrema=[ordered]@{}
    foreach($key in @('M11','M22','M12','UZ')){$extrema[$key]=@{min=$null;max=$null}}
    $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    for($i=0;$i -lt $count;$i++){
      $cell=$elm[$i]; $vertex=$point[$i]; $key="$($panel.panel)|$cell|$vertex"
      if($lc[$i] -cne $Case -or $object[$i] -cne $name -or $stepType[$i] -cne $Step -or $stepNum[$i] -ne $StepNumber){
        throw "Salida de losa distinta de la solicitada: $($object[$i]) / $($lc[$i]) / '$($stepType[$i])' / $($stepNum[$i]); se esperaba $name / $Case / '$Step' / $StepNumber."
      }
      if(!$panel.cells.Contains($cell) -or $vertex -cnotin $panel.cells[$cell] -or !$seen.Add($key)){throw "Muestra de losa ambigua o fuera de la malla: $key."}
      $value=@($m11[$i],$m22[$i],$m12[$i]); AssertFinite $value
      $Samples[$key]=$value
      $moments.Add(@($cell,$vertex,$value[0],$value[1],$value[2]))
      Add-ShellExtrema $extrema 'M11' $value[0] $vertex $panel.points[$vertex] $cell
      Add-ShellExtrema $extrema 'M22' $value[1] $vertex $panel.points[$vertex] $cell
      Add-ShellExtrema $extrema 'M12' $value[2] $vertex $panel.points[$vertex] $cell
    }
    foreach($vertex in $panel.points.Keys){
      $n=0
      [string[]]$pointObject=@(); [string[]]$pointElement=@(); [string[]]$labels=@(); [string[]]$steps=@(); [double[]]$numbers=@()
      [double[]]$ux=@(); [double[]]$uy=@(); [double[]]$uz=@(); [double[]]$rx=@(); [double[]]$ry=@(); [double[]]$rz=@()
      Check ($sap.Results.JointDispl($vertex,[ETABSv1.eItemTypeElm]::Element,[ref]$n,[ref]$pointObject,[ref]$pointElement,[ref]$labels,[ref]$steps,[ref]$numbers,[ref]$ux,[ref]$uy,[ref]$uz,[ref]$rx,[ref]$ry,[ref]$rz)) 'Shell.JointDispl'
      if($n -ne 1 -or $pointElement[0] -cne $vertex -or $labels[0] -cne $Case -or $steps[0] -cne $Step -or $numbers[0] -ne $StepNumber){throw 'Desplazamiento de malla de losa no unívoco.'}
      AssertFinite @($uz[0])
      $Samples["$($panel.panel)||$vertex"]=@($uz[0])
      Add-ShellExtrema $extrema 'UZ' $uz[0] $vertex $panel.points[$vertex]
    }
    [pscustomobject]@{panel=$panel.panel;moments=$moments.ToArray();momentSamples=$count;displacementSamples=$panel.points.Count;extrema=$extrema}
  }
}

function Compare-ShellMesh($Before,$After) {
  Near 'Shell.reopen.panelCount' $After.Count $Before.Count 0
  for($i=0;$i -lt $Before.Count;$i++){
    $a=$Before[$i];$b=$After[$i]
    Same 'Shell.reopen.panel' $b.panel $a.panel
    Near 'Shell.reopen.elementCount' $b.elements $a.elements 0
    Near 'Shell.reopen.pointCount' $b.points.Count $a.points.Count 0
    Near 'Shell.reopen.maxSide' $b.maxSide $a.maxSide
    Same 'Shell.reopen.cells' ($b.cells | ConvertTo-Json -Compress) ($a.cells | ConvertTo-Json -Compress)
    Same 'Shell.reopen.points' ($b.points | ConvertTo-Json -Compress) ($a.points | ConvertTo-Json -Compress)
    Same 'Shell.reopen.axes' ($b.axes -join ',') ($a.axes -join ',')
  }
}

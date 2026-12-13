# Cerramientos geométricos de los paños. La carga del reparto se aplica una sola vez en las barras.
function Add-NexoWindPanelObjects($sap,$panels,$pointNames){
 $objects=@{}
 foreach($panel in $panels){
  [string[]]$points=@($panel.nodeIds|ForEach-Object {$pointNames[$_]})
  $key=($points|Sort-Object) -join '|'
  if(!$objects.ContainsKey($key)){
   $name=''
   Check ($sap.AreaObj.AddByPoint($points.Count,[ref]$points,[ref]$name,'None',('NX_WP_'+($objects.Count+1)))) 'WindPanel.AddByPoint'
   $objects[$key]=[pscustomobject]@{name=$name;points=$points;panels=[System.Collections.Generic.List[string]]::new()}
  }
  $objects[$key].panels.Add($panel.id)
 }
 return @($objects.Values | Sort-Object name)
}

function Confirm-NexoWindPanelObjects($sap,$objects){
 foreach($object in $objects){
  $count=0;[string[]]$points=@();$property=''
  Check ($sap.AreaObj.GetPoints($object.name,[ref]$count,[ref]$points)) 'WindPanel.GetPoints'
  Check ($sap.AreaObj.GetProperty($object.name,[ref]$property)) 'WindPanel.GetProperty'
  Near 'WindPanel.points' $count $object.points.Count 0
  Same 'WindPanel.connectivity' (($points|Sort-Object) -join '|') (($object.points|Sort-Object) -join '|')
  Same 'WindPanel.section' $property 'None'
 }
}

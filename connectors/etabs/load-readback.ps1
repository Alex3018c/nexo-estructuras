# ETABS 21+ normaliza cargas verticales: +Z=6; gravedad (-Z)=10.
# No se aceptan direcciones proyectadas, locales o sistemas desconocidos.
function Read-GlobalUniform([int]$Direction,[string]$System,[double]$Start,[double]$End){
 if($System -cne 'Global'){throw 'Sistema de carga distribuida no soportado.'}
 $axis=switch($Direction){4{'X'}5{'Y'}6{'Z'}10{'Z'}default{throw 'Dirección distribuida no soportada; no se sustituye por una proyección.'}}
 $sign=if($Direction -eq 10){-1.0}else{1.0}
 [pscustomobject]@{direction=$axis;start=$Start*$sign;end=$End*$sign}
}

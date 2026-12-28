-- Augevisión · contenido inicial de la clínica
-- Textos publicados por la clínica en augevision.es, con erratas corregidas. A partir de
-- aquí administración los edita desde la aplicación; este archivo no se vuelve a tocar.
-- Quedan en borrador los dos textos con límites de graduación distintos a los de la página
-- de ortoqueratología, hasta que la clínica confirme cuál es el correcto.

insert into public.clinica (direccion, telefono, movil, correo, web, facebook, instagram, mapa) values
  ('Calle Eslava, 13, 29002 Málaga', '951 35 19 64', '640 793 414', 'citas@augevision.es', 'https://augevision.es',
   'https://www.facebook.com/augevision', 'https://www.instagram.com/augevision', 'https://www.google.com/maps/search/?api=1&query=Augevisi%C3%B3n+Calle+Eslava+13+M%C3%A1laga');

insert into public.contenidos (seccion, slug, titulo, imagen, resumen, orden, publicado, cuerpo) values
  ('optometria', 'que-es-la-optometria', 'Qué es la optometría', 'foroptero', 'La optometría es la ciencia que estudia el desarrollo y el funcionamiento del sistema visual.', 10, true, 'También estudia las alteraciones no patológicas y los tratamientos ópticos y optométricos, así como las normas de salud e higiene visual.
## Nuestro objetivo
El objetivo del optometrista es prevenir, detectar y resolver problemas visuales para poder mejorar la eficacia y el rendimiento del sistema visual. Es una profesión libre, sanitaria (no médica) e independiente en la asistencia primaria.
Dentro de la optometría existen varias disciplinas o filosofías de trabajo:
- Estructural: basan su estudio en conseguir 100% de agudeza visual.
- Funcional: todos los problemas visuales son derivados de estrés y tienen unos valores estadísticos que una vez alcanzados esos valores el sistema está bien.
- Modelo comportamental o del desarrollo: enfatiza la función del desarrollo visual del paciente y el funcionamiento de la conducta total del paciente. Las medidas son consideradas dentro del marco de las metas, capacidades y necesidades de cada uno de los pacientes. Este enfoque que es nuestro modelo de trabajo en Augevision, aplica algunas técnicas utilizadas en el modelo funcional junto con la integración de todos los sistemas sensoriales.
## En Augevisión somos especialistas en optometría
Nuestro modelo de trabajo está dedicado al cuidado de la visión desde el punto de vista del desarrollo y la organización, enmarcada en el contexto global, diagnosticando y tratando las anomalías visuales de forma multidisciplinar, para conseguir el máximo rendimiento del paciente con el menor consumo de energía.
No es lo mismo ver que entender lo que vemos. A través de la vista, nuestros ojos recogen información del medio ambiente que les rodea, la cual es convertida en una “señal eléctrica” que por medio de conducciones nerviosas, llega hasta la zona del cerebro encargada de procesar la información visual, llamada corteza visual. Si esta zona del cerebro no está debidamente programada, a menudo no será capaz de “procesar” o “descodificar” con exactitud lo que los ojos han visto.
Es decir yo puedo ver, pero mi cerebro no entiende o no sabe interpretar del todo lo que ve. Pero el proceso no termina ahí puesto que la visión está influida por todos los sistemas sensoriales, es un proceso bidireccional y busca la homeostasis del sistema.
Esta disciplina trabaja a partir de profundos conocimientos en neurofisiología, desarrollo motor y cognitivo, lateralidad, procesamiento auditivo, nutrición.
Es por ello que nuestra evaluación no se basa solamente en medir la agudeza visual o los problemas refractivos. El trabajo del Optometrista es entrar en la mente de la persona para comprender cómo está utilizando su sistema visual, elaborando un plan de trabajo con el objetivo de realizar cambios que permitan mejorar el rendimiento visual y adecuar el sistema visual a las necesidades del individuo.
La Optometría comportamental es una especialidad de la optometría que trabaja especialmente en el campo del desarrollo y del aprendizaje.
## Profesionalidad
El Optometrista es un profesional altamente cualificado conocedor del desarrollo general del individuo y de la interactuación de la visión en esta generalidad.
Para ello además de cursar estudios universitarios de Grado o Doctorado en Óptica y Optometría, ha de realizar formación especializada en neurofisiología, desarrollo motor, desarrollo cognitivo, terapias psicopedagógicas, clínica optométrica, diagnóstico y tratamiento de problemas visuales, diagnóstico y tratamiento de los problemas de desarrollo motor, aspectos de lateralidad y direccionalidad, procesamiento de la información, técnicas de reeducación visuocognitivas, uso de técnicas especiales: fototerapia, filtros para la lectura y escritura, prismas posturales, prismas compensatorios, etc.
## Estudios avanzados
Realizando un estudio optométrico, que incluye evaluación de eficacia visual, evaluación de procesamiento visual y evaluación de la visión en la postura. Ya sea un niño, adulto y personas que después de alguna lesión o daño cerebral su sistema visual está comprometido. Se trata de mejorar las habilidades visuales con el objetivo de obtener un mejor rendimiento escolar, laboral o incluso deportivo con el menor consumo de energía posible.
Como profesionales de la visión tenemos también a los oftalmólogos. Los oftalmólogos son médicos especialistas en estudiar las enfermedades del ojo y su tratamiento. Ambos trabajos se deben realizar en conjunto. Tan importante es saber cómo está nuestro órgano como conocer su funcionamiento.'),
  ('optometria', 'vision-y-vista', 'Visión y vista', 'ojo', 'La vista ocurre solo en los ojos, mientras que la visión es la interrelación entre los ojos, el cerebro y el resto del cuerpo.', 20, true, 'Ver un 100 % significa que la agudeza visual de esa persona a 6 metros es clara: tiene una buena agudeza visual, pero es un error decir que su visión es perfecta.
La visión consiste en ver más que el 100 %: nos permite dar significado y comprender lo que vemos. Por lo tanto, visión no es sinónimo de vista.
## Fuente sensorial
Podemos definir la visión como un complejo mecanismo senso-cognitivo-motor, por el que damos significado a la realidad externa captada a través de nuestros ojos. Es la principal fuente de información sensorial (80%), condicionando la percepción, aprendizaje, cognición y ejecución motora de la persona.
Estas habilidades se van desarrollando progresivamente desde el nacimiento y se desarrollan en paralelo junto al proceso de andar y hablar. Nacemos con vista pero la visión se aprende, construyéndose una sobre otra y una buena parte de ellas las podemos evaluar en un examen de visión diseñado para detectar este tipo de problemas.
## ¿Cuándo hay que hacer un examen optométrico?
- A los 6-12 meses de edad.
- A los 2-3 años de edad.
- A los 4-6 años de edad.
- Después de los 6 años de edad, revisiones anuales.
Además te aconsejamos una evaluación de eficacia visual si algunas de las siguientes habilidades no están al 100%.
## Las nueve habilidades visuales
### Agudeza visual
Medida de la nitidez de la vista. Se desarrolla de cerca y de lejos. Nosotros la evaluamos tanto de cerca como de lejos y en mono/binocular. Puede estar determinada por un problema refractivo: miopía, hipermetropía y/o astigmatismo.
### Movimientos oculares
Habilidad para seguir un objeto con los ojos, ya sea en movimiento o para mirar de un punto a otro del espacio. Se deben realizar de forma precisa y saber dirigir perfectamente los ojos donde nosotros queremos de forma rápida y precisa. Los diferentes tipos de movimientos oculares son: seguimientos, sacádicos, fijación, versiones y vergencias. Todos ellos fundamentales para mantener la atención en la actividad a realizar, la lectura y los deportes.
### Acomodación o habilidad de enfoque
Habilidad de poder mantener nítido el objeto que estamos mirando de una forma cómoda y eficaz durante un tiempo determinado y flexible para poder enfocar de lejos o cerca. Se utiliza, por ejemplo, para cambiar de la pizarra al papel o viceversa (en edad escolar) y para mirar del coche a la carretera (en edad adulta). El foco está íntimamente relacionado con la habilidad para sostener la Atención Visual. Muy importante a tener en cuenta en el aprendizaje puesto que la cognición implica acomodación.
### Coordinación ocular o binocularidad
Es la capacidad de mantener los dos ojos apuntando al mismo sitio del espacio, para poder superponer las imágenes de ambos ojos y obtener una imagen única. Gracias a esta imagen única se puede tener visión en estéreo (visión en 3D).
### Visión periférica
La habilidad de registrar o interpretar lo que está sucediendo a nuestro alrededor mientras se está atendiendo a una tarea central específica.
### Integración visuo-motora
Coordinar el movimiento de los ojos con el movimiento de las manos.
### Visión espacial
Reconocimiento visual del espacio y de las relaciones espacio-temporales.
### Percepción visual
Interpretación de la información visual, reconocimiento de imágenes, memoria visual, visualización, identificación de la información importante, etc.
### Integración visuo-auditiva
Coordinar la información auditiva con la información visual.'),
  ('optometria', 'vision-y-aprendizaje', 'Visión, desarrollo y aprendizaje', 'cuaderno', 'El aprendizaje es un proceso complejo donde el papel de la visión es crucial.', 30, true, '> El 73 % de los niños con problemas de aprendizaje tienen problemas visuales.
## Desarrollo
El desarrollo del aprendizaje es un circuito que funciona en forma de “bucle”, tenemos rutas sensoriales de entrada de información como son la visión, la audición, el tacto, el gusto, el olfato y el equilibrio; toda esta información entra al cerebro y se realiza el procesamiento de la información obteniendo una respuesta que puede ser en forma de movimiento, conducta, lenguaje o función manual.
Cuando hablamos de problemas de aprendizaje la mayoría de los profesionales, se refieren a problemas en la ruta de salida, como es la lectura, escritura, matemáticas y/o procesos cognitivos.
Pero el ser humano va desarrollándose y progresando en niveles de aprendizaje. De manera que difícilmente conseguirá alcanzar un óptimo nivel de aprendizaje cognitivo si no ha desarrollado un óptimo aprendizaje motor (integración de reflejos primitivos) y si sus rutas de entrada (visión, audición, equilibrio, etc.) no están en correcto desarrollo.
## Época escolar
Ante un problema de rendimiento escolar debemos preguntar cuándo las dificultades de aprendizaje son debidas a un problema de visión y cuándo no y es aquí donde la Optometría tiene un papel importante. Tras un examen Optométrico completo, un examen de eficacia visual más un examen de procesamiento visual, sabremos si el niño puede asumir las tareas con las que se encuentra en la edad escolar. En ocasiones, personas con problemas de aprendizaje relacionados con la visión no pueden mantener su trabajo en visión próxima. Cuidado porque hay muchas veces que se diagnostican a niños de déficit de atención con y sin hiperactividad, dislexia, etc, sin haber evaluado la FUNCIÓN VISUAL.
Como la visión y el aprendizaje están íntimamente relacionados, en muchas ocasiones un problema de aprendizaje está enmascarando a un problema visual. Todos los niños deberían pasar un examen visual completo realizado por un Optometrista, alrededor de la edad de comienzo de la lectoescritura.
## Signos y síntomas que pueden indicar un problema visual
- Se queja de visión borrosa.
- Se frota los ojos frecuentemente.
- Dice que se le cansan los ojos.
- Tiene dolores de cabeza cuando lee o escribe.
- Tuerce algún ojo.
- Se tapa un ojo cuando lee o escribe.
- Retraso o ausencia de lectura.
- Mueve la cabeza excesivamente al leer.
- Pierde el lugar de lectura, se salta líneas al leer.
- Usa el dedo al leer.
- Problemas de velocidad lectora.
- Comprensión lectora baja.
- Cortos periodos de atención.
- Confunde palabras que empiezan de forma similar.
- Dificultad para reconocer letras, palabras o formas simples.
- Se acerca mucho al papel.
- Posturas raras en la mesa.
- No puede distinguir entre la idea principal y los detalles que no son importantes.
- Problemas para aprender conceptos básicos de matemáticas, tamaño, magnitud y posición.
- Problemas para visualizar lo que lee.
- Problemas con conceptos matemáticos.
- Pobre representación visual del material presentado.
- Escritura y dibujo descuidado.
- No se mantiene sobre la línea.
- Pobre habilidad para copiar.
- Dificultad en actividades físicas que impliquen cálculo de distancias.
- Puede responder oralmente pero no por escrito.
- Problemas para aprender derecha e izquierda.
- Invierte letras y palabras.
- Dolores de cabeza o náuseas relacionadas con los deberes.
## ¿Tienes algunos de estos síntomas?
Si tienes alguno de estos síntomas te aconsejamos una evaluación de procesamiento visual donde evaluaremos:
- Habilidades perceptuales: memoria visual, discriminación visual, relaciones visuoespaciales, memoria visual secuencial, constancia de formas, cerramiento visual y figura fondo.
- Examen de desarrollo motor.
- Habilidades visuo-espaciales.
- Integración visuo-motora.
- Lateralidad.
- Velocidad lectora.'),
  ('optometria', 'vision-y-postura', 'Visión y postura', 'postura', 'La postura es la posición relativa de las distintas partes del cuerpo respecto a un sistema coordinado.', 40, true, '## Tres sistemas de referencia
- Egocéntrica (respecto a sí mismo), formado por el sistema neuroendocrino y autónomo.
- Exocéntrica (respecto al ambiente), formas, colores, distancias decodificación y comprensión de las mismas.
- Geocéntrica (respecto al campo gravitatorio), movimientos corporales, postura y equilibrio.
## Relación entre visión y postura
Fue en 1840 Moritz Heinrich Romberg el primero en relacionar visión y postura, en su libro “Enfermedades nerviosas del hombre”. Los máximos exponentes en cuanto a visión y postura, vienen de la escuela portuguesa, el Dr. Da Cunha (médico rehabilitador, ya fallecido) y el Dr. Da Silva (oftalmólogo estrabólogo). Ambos establecen los test para evaluar posturalmente el captor ocular y definen un síndrome de deficiencia postural.
La información que proviene de los pies, de los ojos, del vestíbulo y de los elementos somato-sensoriales son analizadas por el sistema nervioso y dan como resultado el ajuste de los músculos posturales para que el centro de gravedad del cuerpo sea mantenido lo más cerca posible de la posición correcta.
Si esta información no es correcta por parte de algún captor, se produce un trabajo suplementario del organismo para restablecer el equilibrio, lo que origina diferentes trastornos fisiológicos, llamado síndrome de deficiencia postural o síndrome de disfunción propioceptiva.
## Síntomas que nos dicen que tu visión puede estar interfiriendo en tu postura
### Dolor de cabeza
Cefalea, migraña.
### Desequilibrio
Vértigo, mareo, desequilibrio momentáneo, caídas frecuentes.
### Perturbación cognitiva
Dislexia, disgrafía, dislalia, déficit de atención.
### Perturbación sensorial
Escotomas visuales, sensación de falso movimiento, diplopia monocular, sordera de percepción.
### Perturbación de la localización espacial
Localización egocéntrica incorrecta, deformación del espacio, percepción incorrecta de la verticalidad, dificultad en reconocer la izquierda y la derecha, dificultad para conducir en autopistas pero no en carreteras, incomodidad al estar en centros comerciales.
### Déficit de localización corporal
Muerde la lengua, los labios o las mejillas, choca con las mesas, sillas o puertas, camina torcido, tropieza con los propios pies, se le caen los objetos de las manos con facilidad.
### Síntomas digestivos
Vómitos y náuseas.
### Descoordinación motora
Dificultad en respetar las líneas, dificultad en los trabajos manuales, dificultad en los dibujos, descoordinación oculomotora.
### Déficit de convergencia ocular
Rechaza la lectura, se le mueven las palabras, se cansa al realizar trabajos de cerca, astenopía visual.
> Si tienes algunos de estos síntomas puede que tu sistema visual y tu postura no estén en equilibrio, no dudes en pedir cita para una evaluación de eficacia visual más postura.
## Posturología
La posturología es una disciplina holística en la que es necesaria la interacción conjunta con otros profesionales (odontólogos, fisioterapeutas, osteópatas, podólogos, kinesiólogos y optometristas). En Augevisión colaboramos con profesionales que trabajan la postura de forma holística y dependiendo del paciente actuaremos nosotros si es el captor visual el que ocasiona el desequilibrio o derivaremos al profesional oportuno.'),
  ('problemas', 'te-podemos-ayudar', 'Te podemos ayudar', 'letras', 'Algunos signos y síntomas que pueden indicar un problema visual.', 10, true, '## Error refractivo no corregido
Estos síntomas pueden estar provocados por un error refractivo no corregido:
- Ver mal de lejos.
- Ver mal de cerca.
- Ver borroso.
- Frotarse los ojos con frecuencia.
- Cansancio ocular después de realizar tareas de cerca.
- Dolores de cabeza cuando lee.
## También te podemos ayudar
- Atención deficitaria.
- Pérdidas de atención continuadas.
- Baja velocidad lectora.
- Te pierdes cuando lees.
- Omites o saltas palabras al leer.
- Cambias letras o palabras.
- Dificultad al copiar de la pizarra al papel.
- Uso del dedo como guía.
- Problemas de comprensión lectora.
- Realizas las actividades de lectura y escritura muy cerca.
- Posturas corporales anómalas.
- Cierras un ojo o te lo tapas para leer o escribir.
- Visión borrosa al realizar tareas que impliquen lejos y cerca.
- Ojos enrojecidos o cansados después de realizar el trabajo.
- Dolores de cabeza cuando lees o escribes.
- Parpadeo excesivo.
- Pobre ejecución en deportes que impliquen control de distancias.
Si tienes alguno de estos síntomas podemos estar ante un problema oculomotor, acomodativo o binocular.
## Posible problema de procesamiento visual
Las deficiencias en el procesamiento visual, a menudo, son barreras para la eficacia en el aprendizaje.
### Discriminación visual
Hablamos de la capacidad para analizar las diferencias o similitudes entre las cosas, como por ejemplo distinguir una palabra de la otra, la letra “b” y la letra “d”, etc. o una imagen de otra. Un problema de discriminación visual puede provocar confusión de palabras con principios y finales similares.
### Memoria visual
Capacidad de recordar una imagen que se nos ha presentado visualmente. Una baja memoria visual puede generar dificultades en la asociación de lo visual con lo verbal y un aumento de faltas de ortografía.
### Memoria visual secuencial
Capacidad para recordar imágenes en secuencia. Problemas en la memoria visual secuencial provocarán reducción en la comprensión lectora.
### Constancia de la forma
Capacidad para reconocer un objeto aunque cambie su tamaño, color o posición. Un problema relacionado con la constancia de forma puede dar lugar a una confusión de palabras con principios o finales similares.
### Figura-fondo
Es la capacidad para discriminar la figura respecto al fondo. Deficiencias en esta área provocará deficiencias de atención y problemas en obtener la idea principal.
### Relación viso-espacial
Habilidad para discriminar la posición relativa de un objeto.
Un nivel bajo de esta habilidad puede generar inversiones en la lectura, dificultades en la direccionalidad, problemas de orientación.
### Cierre visual
Capacidad de visualizar toda la información sin necesidad de tener todos los detalles presentes, o de identificar un objeto aunque éste no sea visible del todo.
Cuando esta capacidad está reducida, el niño requiere de más información o ejemplos para llegar a conclusiones.
### Coordinación ojo-mano
Es esencial para realizar una escritura precisa y sin estrés, y para rendir eficazmente en las actividades deportivas.
### Lateralidad y direccionalidad
Dificultad con la lateralidad y la direccionalidad.
> Las gafas convencionales no son suficientes para tratar un problema de procesamiento visual, necesitamos un tratamiento individualizado de Terapia Visual.
Por tanto, todo tipo de mejora en las habilidades visuales dará como resultado una mejor eficacia y concentración en el aprendizaje.
## Signos visuales después de un traumatismo
Después de sufrir un traumatismo craneoencefálico muchas de las funciones vitales básicas se pueden ver alteradas como caminar, hablar, etc, cuando las habilidades motoras fallan se ve rápidamente. Cuando una habilidad sensorial como es la visión se altera, no es tan fácil su detección.
Algunos de los síntomas son:
- Mareos.
- Inestabilidad.
- Migrañas.
- Visión doble.
- Visión borrosa.
- Sensibilidad a la luz.
- Pérdida de contraste en los colores.
- Pérdida del campo visual.
- Dificultad de concentración.
- Problemas de lectura.
- Juicio espacial/percepción de profundidad reducidos.
- Dolores de cuello al realizar posturas anómalas de cabeza.'),
  ('problemas', 'estrabismo', 'Estrabismo', 'letras-estrabismo', 'Hablamos de estrabismo cuando los dos ojos de una persona no apuntan al mismo sitio en el espacio.', 20, true, '## Tipos
- Endotropía: cuando un ojo está recto y el otro hacia dentro.
- Exotropía: cuando un ojo está recto y el otro hacia fuera.
- Hipertropía: cuando uno está recto y el otro hacia arriba.
- Hipotropía: cuando uno está recto y el otro hacia abajo.
## Alteraciones y causas
En los estrabismos, a veces un ojo se tuerce hacia fuera o hacia dentro, hacia arriba o hacia abajo, a veces alternan los ojos para torcer y a veces hay combinaciones de desviaciones. Esta alteración puede provocar una visión doble o puede ocurrir que la información que viene del ojo torcido, el cerebro la elimine para no ver doble.
Las causas pueden ser múltiples: anisometropía (diferencia importante de refracción entre ambos ojos), ambliopía (ojo vago), problemas binoculares, acomodativos, patologías o lesiones cerebrales.
Es importante destacar que en la edad adulta no es habitual desarrollar estrabismo a no ser que se tuviera antes y ahora se haya descompensado, o que exista una patología subyacente o una lesión cerebral. 
> Si en la edad adulta aparece visión doble repentina o un estrabismo, se debe ir a un neurólogo para descartar una patología grave.
## Detección precoz
La detección precoz es fundamental para la obtención de buenos resultados en el tratamiento del caso.
Se debería hacer una evaluación visual a los seis meses de edad para poder detectar a tiempo estos problemas, valorar cómo se está desarrollando la visión binocular y otra a los cinco años, antes de que el niño empiece en el cole con la lecto-escritura, para asegurarnos que todas las habilidades visuales implicadas en este proceso están preparadas para un correcto aprendizaje.
Un paciente con estrabismo requiere una evaluación exhaustiva realizada por un profesional calificado y experimentado.
En Augevisión realizamos un estudio exhaustivo, una evaluación donde no puede faltar la evaluación del sistema binocular en profundidad, de lejos y de cerca. Normalmente lo único que se evalúa es la agudeza visual. Gracias a nuestro estudio podemos saber dónde está realmente el problema y cómo poder ayudarle.
## Recuperación
Un porcentaje muy pequeño (5%) de personas con estrabismo tienen problemas en los músculos, la mayoría de los estrabismos son el resultado de un pobre control neuromuscular del movimiento del ojo.
Hoy en día hay diferentes técnicas para abordar un estrabismo como son la cirugía, prismas compensatorios, toxina botulínica y terapia visual.
Gracias a la plasticidad cerebral no existe límite de edad para abordar el estrabismo, dicho esto hay que puntualizar que hay un periodo llamado periodo sensitivo que es aproximadamente hasta los ocho años donde nuestro sistema está más abierto y es más fácil la recuperación del estrabismo, pero no significa que no se pueda recuperar en los años posteriores; simplemente la capacidad de entrada de información y la facilidad neuronal serán menores y puede que necesite más tiempo para obtener los mismos resultados.
En Augevisión abordamos los estrabismos desde el desarrollo, realizando sesiones semanales de terapia visual individualizada de una hora de duración, donde potenciamos y trabajamos para que el paciente sepa cómo tiene que utilizar sus ojos de forma binocular y comience a sentir el espacio de forma diferente. Así mejorar algo estético, sus ojos están derechos y también su forma de vida al poder ver la vida en 3D, sin límite de edad.'),
  ('problemas', 'ambliopia', 'Ambliopía', 'letras-ambliopia', 'La ambliopía es un problema binocular con afectación monocular.', 30, true, 'La definición clásica de ambliopía proviene del griego “Amblyos=ciego” y “Opia=visión”. Se define como una disminución de agudeza sin que haya justificación orgánica que la origine.
## Alteraciones y causas
Estamos ante un caso de ambliopía u ojo vago cuando no se consigue agudeza visual del 100% ni con la mejor corrección óptica que pueda llevar el paciente. La principal causa de la ambliopía es la supresión constante, al llegar a nuestro cerebro dos imágenes tan distintas, se crea una competencia binocular y al no poder fusionarlas se ve obligado a anular una de ellas provocando la supresión de ese ojo.
En cuanto a anomalías sensoriales más frecuentes que provoquen ambliopía tenemos el estrabismo y existen factores de riesgo que favorecen la aparición de la ambliopía como son:
- Prematuros.
- Parálisis cerebral.
- Síndrome de Down.
- Toxoplasmosis.
- Discapacidad intelectual.
- Síndromes oculares.
- Enfermedades sistémicas.
La detección precoz es fundamental para la obtención de buenos resultados en el tratamiento del caso.
No es un ojo vago sino un niño con ambliopía, para nosotros la agudeza visual no es el único problema, evidentemente la agudeza está afectada, pero es un complejo de habilidades las que son alteradas en la ambliopía.
Hay que entender la ambliopía como un problema (a nivel de cerebro y no de ojo) binocular que se manifiesta de forma monocular. Si estamos hablando de que es un problema binocular, tendremos que tratarlo desde el punto de vista de la binocularidad para que pueda mejorar de forma monocular.
Debemos de tener claro que la binocularidad es la capacidad que tenemos algunos mamíferos de utilizar los dos ojos juntos, amplificando de esta manera nuestra visión y dándonos la capacidad de ver en tres dimensiones.
Es por ello que debemos interactuar con el entorno de nuestros bebés para darles oportunidades de alcanzar una buena visión en 3D.
## Recuperación
Existen varios tipos de tratamientos para tratar la ambliopía. El tratamiento por excelencia es la oclusión total (el parche), gotas de atropina, cirugía refractiva.
Los especialistas que usan estos tratamientos hablan de ambliopía como una condición monocular (o rara vez bilateral) cuya mejor agudeza visual corregida es menor a la 1.0, en ausencia de alguna anomalía estructural o patológica y es por ello que su tratamiento se centrará en la mejora de la agudeza visual monocular.
En Augevisión vemos la ambliopía como un problema de competencia binocular, donde no solo puede estar afectada la agudeza visual sino también otras habilidades visuales que tendrán un gran impacto en la vida de la persona y por ello nuestro tratamiento no es el clásico.
Gracias a la plasticidad cerebral no existe límite de edad para abordar la ambliopía, dicho esto hay que puntualizar que hay un periodo llamado “periodo sensitivo” que es aproximadamente hasta los ocho años donde nuestro sistema está más abierto y es más fácil la recuperación de la ambliopía, pero no significa que no se pueda recuperar en los años posteriores; simplemente la capacidad de entrada de información y la facilidad neuronal serán menores y puede que necesite más tiempo para obtener los mismos resultados.
En Augevisión abordamos la ambliopía desde el desarrollo, realizando sesiones semanales de terapia visual individualizada de una hora de duración, donde potenciamos y trabajamos no solo la agudeza visual sino todas las habilidades afectadas, consiguiendo un buen desarrollo visual sin límite de edad.
> En Augevisión así vemos la ambliopía y por ello nuestro tratamiento no es el clásico'),
  ('problemas', 'traumatismo', 'Traumatismo', 'cervical', 'La alta incidencia de disfunciones visuales en el cerebro dañado por un traumatismo es una razón competente para la evaluación y el tratamiento optométrico.', 40, true, '## ¿Has sufrido algún traumatismo?
Hablamos de traumatismo en el cuero cabelludo, el cráneo o el cerebro, a una lesión que puede ser un pequeño abultamiento en el cráneo o una lesión cerebral grave, etc. Un traumatismo craneal abierto o penetrante significa que usted fue golpeado con un objeto que rompió el cráneo e ingresó al cerebro.
Los traumatismos craneoencefálicos se pueden producir por causas externas accidentes de tráfico, latigazo cervical, agresiones, ciertos deportes, etc. o por causas internas ictus, accidentes cerebrovasculares, tumores, etc.
Después de sufrir un traumatismo craneoencefálico muchas de las funciones vitales básicas se pueden ver alteradas como caminar, hablar, etc. Cuando las habilidades motoras fallan se ve rápidamente. Otra cosa distinta es cuando una habilidad sensorial se altera como es la visión.
## Daños a nivel visual
- Daño Periférico-central.
- Falta de integración periférico-central.
- Pérdida de campo visual.
- Problemas oculomotores.
- Ambliopía.
- Estrabismo.
- Supresión-diplopia.
- Problemas acomodativos.
## Signos visuales
Estos son algunos de los signos que podrían padecer después de sufrir un traumatismo:
- Mareos.
- Inestabilidad.
- Migrañas.
- Visión doble.
- Visión borrosa.
- Sensibilidad a la luz.
- Pérdida de contraste en los colores.
- Pérdida del campo visual.
- Dificultad de concentración.
- Problemas de lectura.
- Juicio espacial/percepción de profundidad reducidos.
- Dolores de cuello al realizar posturas de cabeza anómalas para poder ver bien.'),
  ('problemas', 'control-de-miopia', 'Control de la miopía', 'gafas', 'Estrategias para intentar que la miopía aumente lo menos posible.', 50, true, 'La miopía es un defecto de refracción del ojo en el cual los rayos de luz paralelos convergen en un punto focal situado delante de la retina, en lugar de converger en la misma retina; es el defecto inverso a la hipermetropía, en la que los rayos de luz llegan a la retina antes de converger.
Hay diferentes teorías acerca de las causas de este proceso, aunque parece que está bastante claro que hay dos factores que intervienen:
- Factores genéticos.
- Factores ambientales (trabajo en visión próxima, desarrollo cultural, raza, procedencia geográfica…).
La comunidad científica todavía no ha concluido qué elementos influyen más en el desarrollo y evolución de la miopía, pero está de acuerdo que la combinación de estos factores genéticos y ambientales puede tener mucho que ver en la prevalencia y aumento de la miopía.
La incidencia de este defecto refractivo, generalmente evolutivo, no es igual en todas las culturas ni sociedades, y es precisamente donde el número de miopes supone un alto porcentaje de la población, como en los países asiáticos, donde ha aumentado el interés por nuevas estrategias para controlar su avance. El motivo de dicho control es intentar evitar que alcance elevados valores que sabemos que van a conllevar manifestaciones patológicas asociadas (glaucoma, degeneraciones vítreas y retinianas entre otras).
## Estrategias
- Hipocorrección.
- Adición en visión próxima (bifocales y progresivos).
- Lentes de contacto rígidas o blandas.
- Fármacos (no pudiendo usar nosotros este método).
- Ortoqueratología.
Actualmente, de entre todos estos sistemas, el método de primera elección para el control de la miopía en niños y adolescentes sería la ortoqueratología, con numerosos estudios que lo avalan.
## ¿Por qué es posible que se controle la miopía con orto-k?
Según las últimas investigaciones parece ser que la fóvea no juega un papel dominante en el desarrollo refractivo del ojo, siendo mucho más importante la calidad de la imagen retiniana periférica como señal para el aumento de la longitud axial del ojo.
En Augevisión tras estudiar tu caso elegiremos la mejor elección de entre todos los tratamientos para intentar que tu miopía aumente lo menos posible.'),
  ('tratamientos', 'terapia-visual', 'Terapia visual', 'sala-de-terapia', 'Programa de procedimientos individualizado que se prescribe para eliminar o mejorar las habilidades visuales.', 10, true, '> La habilidad de VER se aprende como se aprende a andar o a hablar
## Qué es la Terapia Visual
La terapia visual es un programa de procedimientos individualizado que se prescribe para eliminar o mejorar las habilidades visuales y la integración de dichas habilidades con el resto de los sentidos: auditivo, equilibrio, ritmo de manera que consigamos cambiar la manera de utilizar el sistema visual y en consecuencia mejorar el rendimiento escolar/laboral, deportivo además de eliminar o reducir los síntomas que presenta inicialmente el paciente. Creamos una nueva manera de ver y por ello una nueva manera de ver la vida.
## Está indicada en
- Ojos vagos (ambliopía).
- Ojos bizcos (estrabismos).
- Problemas de enfoque y/o coordinación ocular.
- Problemas de aprendizaje con interferencia visual.
- Problemas de desarrollo.
- Problemas neurológicos congénitos o adquiridos.
- Problemas de lateralidad.
- Problemas de reflejos primitivos.
- Problemas de postura.
## Cómo evaluar
Los optometristas son los encargados de evaluar y tratar a los individuos que requieren un tratamiento de terapia visual. En Augevisión el tratamiento se realiza en consulta una vez en semana con una duración de 60 minutos con ejercicios específicos dependiendo del caso y buscando en todo momento el máximo nivel del paciente para conseguir el mejor resultado.
El éxito de la terapia depende en primer lugar de la voluntad del paciente y en el caso de los niños, también de sus padres. Es necesario dedicarle, tiempo, constancia y esfuerzo para hacer los ejercicios de la terapia en casa (durante 20-25 minutos todos los días) de la manera más exacta que les enseñemos para conseguir la máxima eficacia de su rendimiento.
## Terapia eficaz
Para ello en Augevisión contamos con un programa de ayuda para casa donde se explican todos los ejercicios con mucha claridad. La duración del tratamiento dependerá del problema y de los objetivos a conseguir.
Cuando el sistema visual trabaja de manera más eficaz, podemos recibir, procesar y comprender más información visual y en ello nos ayuda la terapia visual.'),
  ('tratamientos', 'fototerapia-de-luces', 'Fototerapia de luces', 'fototerapia', 'Tratamiento visual pasivo que se basa en los efectos que causan en el sistema visual determinadas frecuencias de luz visible.', 20, true, 'La técnica se basa en emisión de luz, aplicando determinados filtros para conseguir la frecuencia de luz adecuada en cada caso, provocando cambios en el sistema visual.
## Qué se consigue
Estimula la bioquímica del cerebro, a través del sistema visual, por la conexión de la retina (el sistema magno y parvocelular) con centros cerebrales como el hipotálamo, el sistema nervioso autónomo (simpático y parasimpático).
La mayoría de las técnicas terapéuticas actuales usadas en fototerapia de luces se basan en los trabajos realizados por el Dr. Harry Riley Spitler, licenciado en Optometría y Medicina en 1920-30, que fue el fundador del College of Syntonic Optometry (www.syntonicphototherapy.com). Descubrió que muchas dolencias sistémicas, mentales, emocionales y visuales eran debidas a desequilibrios en los sistemas nervioso y endocrino. Estudios clínicos posteriores, de los Drs. Robert M. Kaplan (1983) y Jacob Liberman (1986), confirmaron que una gran cantidad de niños con problemas de aprendizaje tenían reducida la sensibilidad de su visión periférica. Demostraron que durante y después de la fototerapia se mejoraba la visión periférica y las capacidades visuales, la memoria, el comportamiento, el estado anímico, el rendimiento en general y el logro académico.
Es un tratamiento visual optométrico que emplea la aplicación de luz a través de unos filtros coloreados con unas frecuencias específicas.
## Cómo se hace
El optometrista realiza un estudio inicial en el que incluye un campo visual para cada ojo, valorando el equilibrio del Sistema Visual Focal (enfoque, acomodación) y el Sistema Visual Periférico (sistema binocular) y como consecuencia de este equilibrio, el porcentaje de campo visual receptivo usado. En base a los resultados decide el tratamiento adecuado para cada caso.
Consigue un equilibrio (sintonía) entre el sistema simpático y parasimpático, por ejemplo la pupila se contrae y dilata de manera más adecuada. Es una terapia pasiva, la persona no realiza ningún ejercicio, tan sólo debe ser consciente de la luz que recibe a través del instrumento. Se estimulan los dos ojos a la vez.
Se puede combinar con cualquier otra terapia. La fototerapia de luces es un tratamiento que actúa a un nivel basal, no por ello menos necesario y potente, pero es muy habitual que después de realizarlo se combine con terapia visual para terminar de desarrollar y automatizar, de forma consciente, las habilidades visuales adquiridas.
## Para qué se utiliza
La fototerapia de luces puede ser utilizada como el tratamiento primario o apoyar otras terapias para ayudar a mejorar el estrabismo, la ambliopía, problemas acomodativos o de convergencia, astenopía, déficit de atención, dificultades de aprendizaje, constricciones de campo visual asociadas a la tensión ocular, disfunciones oculomotoras, etc.'),
  ('tratamientos', 'lentes-y-prismas', 'Lentes y prismas', 'flippers', 'Tratamientos compensatorios que se usan cuando la persona tiene problemas visuales.', 30, true, '## Lentes
Las lentes que usamos como tratamiento pueden ser lentes compensadoras de errores refractivos como la miopía, hipermetropía, astigmatismo y presbicia.
Depende de la distancia o las distancias que queramos potenciar usaremos lentes monofocales (una sola distancia), lentes bifocales (dos distancias) y lentes progresivas (permiten el enfoque a todas las distancias).
También podemos usar las lentes pero no con una función correctora del efecto refractivo, sino para modificar la acomodación, el “esfuerzo” que tiene que hacer el sistema para mantener la imagen única, apreciación del tamaño de los objetos, la localización espacial, la apreciación de nuestro entorno. Suelen ser lentes de baja potencia.
## Prismas
### Prismas compensatorios
Los prismas compensatorios se usan cuando la persona tiene problemas para alinear los ojos (estrabismo) produciendo este dolor de cabeza, visión doble (diplopía), para compensar la desviación del ojo estrábico.
### Prismas posturales
Los prismas posturales se utilizan para modificar la percepción del espacio llevando a la persona a cambiar su postura visual, corporal y a realizar cambios en su comportamiento en general.
### Prismas gemelos
Podemos considerarlos como prismas posturales pero reciben un nombre diferente, porque se prescriben en potencia y base igual en ambos ojos. Se utilizan tanto para tratar los problemas de la visión binocular, problemas acomodativos, lesiones cerebrales y traumatismo craneoencefálico, ayudando a estabilizar el sistema visual, modificar la postura de cabeza, corporal y la marcha.'),
  ('tratamientos', 'contactologia', 'Contactología', 'lentilla', 'La contactología es una disciplina optométrica que se encarga del estudio y adaptación de las lentes de contacto.', 40, true, 'Se utiliza como método de corrección óptica para problemas refractivos (miopía, hipermetropía, astigmatismo y/o presbicia) u otras anomalías visuales (ectásias corneales, nistagmus, post-cirugía refractiva, etc.).
## Beneficios
Las lentes de contacto nos dan como beneficio, mayor igualdad de imágenes a nivel retiniano, aumento del campo visual, resolución de problemas difíciles de abordar con gafas, libertad de movimiento,para que esto ocurra la lente de contacto debe ser adaptada por un especialista en contactología el cual evaluará los aspectos visuales, la salud ocular, estudiando la particularidad del paciente, el tiempo de porte, material de fabricación adecuado, tipo de limpieza y todos los consejos necesarios para una óptima adaptación. Datos a tener en cuenta puesto que un uso incorrecto de la lente o una no reevaluación pueden ser perjudiciales para la salud ocular.
Debemos aclarar que las lentes de contacto se pueden usar desde cualquier edad, siempre que sea la mejor solución para el mejor desarrollo de la visión del paciente.
## Cuándo usar lentes de contacto
En Augevisión recomendamos el uso de lentes de contacto en los siguientes casos:
- Personas que empiezan a necesitar gafas para cerca y no quieren llevar gafas (presbicia).
- Personas que no toleran el material de la gafa o que estéticamente no les gusta usar gafas (compensación de errores refractivos).
- Pacientes donde el error refractivo no se puede abordar con gafa o es muy elevado.
- Pacientes con diferencia de graduación entre un ojo y otro (anisometropía).
- Pacientes con ambliopía (ojo vago).
- Control de miopía.
- Ortoqueratología.
- Alteraciones corneales.
- Queratocono (ectásias corneales).
- Post-cirugía refractiva.
## Uso seguro y recomendaciones de manipulación
Las lentes de contacto son dispositivos sanitarios que requieren una correcta manipulación, higiene y mantenimiento para garantizar la salud ocular y un uso seguro.
Lentes de uso diurno: blandas, rígidas permeables al gas y semiesclerales.
### Antes de manipular las lentes
- Lávese siempre las manos con agua y jabón antes de tocar las lentes.
- Séquese las manos con una toalla limpia que no deje pelusa.
- Manipule las lentes en una superficie limpia y bien iluminada.
### Durante el uso
- Respete el horario de uso recomendado por su especialista.
- No utilice las lentes más horas de las indicadas.
- No duerma con las lentes puestas salvo prescripción expresa.
- Evite el contacto de las lentes con agua del grifo, piscinas, mar, jacuzzis o duchas.
- Si entra agua en contacto con las lentes, retírelas y desinféctelas antes de volver a utilizarlas.
- No comparta nunca sus lentes de contacto.
### Limpieza y mantenimiento
- Utilice únicamente las soluciones de mantenimiento recomendadas.
- Nunca emplee agua del grifo, saliva o soluciones no autorizadas para limpiar las lentes.
- Frote y enjuague las lentes siguiendo las indicaciones del profesional y del fabricante.
- Renueve diariamente la solución del portalentes.
- No reutilice soluciones usadas.
### Portalentes
- Limpie el portalentes regularmente con la solución recomendada.
- Déjelo secar al aire después de cada uso.
- Sustitúyalo cada 1-3 meses o según las recomendaciones del fabricante.
## Cuándo retirar las lentes y consultar
Retire inmediatamente las lentes y contacte con su especialista si presenta:
- Dolor ocular.
- Enrojecimiento persistente.
- Sensibilidad excesiva a la luz.
- Lagrimeo intenso.
- Secreciones.
- Visión borrosa o disminución de visión.
> El agua puede contener microorganismos capaces de adherirse a las lentes de contacto y provocar infecciones oculares potencialmente graves. Por este motivo, las lentes nunca deben entrar en contacto con agua del grifo, piscinas, mar, jacuzzis o duchas.'),
  ('tratamientos', 'ortoqueratologia', 'Ortoqueratología', 'lentilla-mano', 'Tratamiento reversible y seguro que permite compensar tu graduación mientras duermes.', 50, true, 'Gracias a las lentes de contacto de ortoqueratología, puedes tener una visión nítida durante todo el día sin usar gafas ni lentes de contacto durante el día y sin necesidad de cirugía refractiva.
Básicamente se trata la miopía, aunque también puede ser efectiva en hipermetropía y astigmatismo.
## Cómo funciona
Las lentes de contacto de ortoqueratología se utilizan durante las horas de sueño. Durante la noche se producen los cambios corneales necesarios que permiten ver bien durante el día. Los efectos de la lente se producen desde el primer día, alcanzándose los cambios óptimos a los pocos días de uso.
Al tratarse de un proceso totalmente reversible y seguro, si se deja de utilizar la lente de contacto, la córnea vuelve a su estado original. Por esta razón es necesario llevar de manera regular las lentes de contacto para dormir.
## Para quién está indicado
Las lentes de contacto para ortoqueratología están indicadas para la reducción temporal de la miopía e hipermetropía, proporcionando una mejor capacidad visual sin ningún tipo de compensación óptica. El paciente ideal es aquel que presente miopía inferior o igual a -4.50 dioptrías asociada o no a un astigmatismo de hasta 1.50 dioptrías.
En el caso de presentar otro tipo de graduación, en Augevisión evaluaremos la viabilidad del tratamiento.
## Ventajas de la ortoqueratología
La ortoqueratología te permite tener una buena visión sin necesidad de someterte a cirugía, ni de utilizar gafas ni lentes de contacto. Simplemente poniéndote las lentes de contacto durante la noche mientras duermes.
Al no necesitar corrección durante el día se convierte en un sistema ideal para deportistas, personas que presenten sensación de sequedad ocular con sus lentes de contacto o todas aquellas personas que quieran ir sin ninguna corrección durante el día.
La ortoqueratología es un tratamiento especialmente interesante en pacientes jóvenes, ya que diferentes estudios científicos han demostrado la eficacia de este tratamiento en el control de la progresión de la miopía.
## Contraindicaciones
Las lentes de contacto para ortoqueratología no suelen producir problemas pero existe la posibilidad de que en algún momento aparezca alguno de los siguientes síntomas:
- Aumento de la sensación de cuerpo extraño.
- Irritación ocular.
- Sensación inusual a la luz.
- Sensación de pinchazo, escozor y dolor.
- Empeoramiento de la visión de forma repentina.
- Acumulación de secreción en el ojo.
- Lagrimeo continuado.
- Visión borrosa.
- Sequedad ocular.
> Si se presenta alguno de los síntomas mencionados anteriormente se deberá suspender el tratamiento y consultar inmediatamente con Augevisión
Tampoco deberán usarse las lentes de contacto de ortoqueratología en caso de:
- Presentar inflamación, infección, alergias o heridas oculares, cambios en la sensibilidad corneal, heridas o enfermedades en córnea y/o párpados.
## Uso seguro y recomendaciones de manipulación
Las lentes de ortoqueratología están diseñadas para utilizarse durante el sueño y requieren un seguimiento profesional periódico.
### Antes de colocarlas
- Lávese y séquese cuidadosamente las manos.
- Compruebe que las lentes están limpias y en perfecto estado.
- Utilice únicamente los productos de limpieza y conservación recomendados.
### Durante el tratamiento
- Coloque las lentes antes de acostarse.
- Intente dormir el número de horas recomendado por su especialista.
- No utilice las lentes durante el día salvo indicación expresa.
- Acuda a todas las revisiones programadas.
### Higiene y mantenimiento
- Limpie las lentes cada mañana tras retirarlas.
- Utilice exclusivamente las soluciones recomendadas para ortoqueratología.
- No use agua del grifo para limpiar, aclarar o almacenar las lentes.
- Mantenga el estuche limpio y sustitúyalo periódicamente.
### Situaciones especiales
- Si presenta conjuntivitis, infecciones oculares o enfermedades que afecten a la superficie ocular, suspenda temporalmente el uso y consulte con su especialista.
- No continúe utilizando las lentes si observa roturas, depósitos o deterioro.
## Signos de alerta
Suspenda el uso y contacte con nosotros si nota:
- Dolor ocular.
- Ojo rojo persistente.
- Sensación intensa de cuerpo extraño.
- Disminución de visión.
- Fotofobia.
- Secreción ocular.
> El agua puede contener microorganismos capaces de adherirse a las lentes de contacto y provocar infecciones oculares potencialmente graves. Por este motivo, las lentes nunca deben entrar en contacto con agua del grifo, piscinas, mar, jacuzzis o duchas.'),
  ('cuestionarios', 'signos-visuales', 'Signos y síntomas visuales', null, 'Algunos signos y síntomas que pueden indicar un problema visual.', 10, true, '> Los primeros pueden estar provocados por un error refractivo no corregido. Con los demás podemos estar ante un problema oculomotor, acomodativo o binocular.
## Pueden deberse a un error refractivo no corregido
- Ver mal de lejos
- Ver mal de cerca
- Ver borroso
- Frotarse los ojos con frecuencia
- Cansancio ocular después de realizar tareas de cerca
- Dolores de cabeza cuando lee
## También te podemos ayudar cuando te ocurra algo como
- Atención deficitaria
- Pérdidas de atención continuadas
- Baja velocidad lectora
- Te pierdes cuando lees
- Omites o saltas palabras al leer
- Cambias letras o palabras
- Dificultad al copiar de la pizarra al papel
- Uso del dedo como guía
- Problemas de comprensión lectora
- Realizas las actividades de lectura y escritura muy cerca
- Posturas corporales anómalas
- Cierras un ojo o te lo tapas para leer o escribir
- Visión borrosa al realizar tareas que impliquen lejos y cerca
- Ojos enrojecidos o cansados después de realizar el trabajo
- Dolores de cabeza cuando lees o escribes
- Parpadeo excesivo
- Pobre ejecución en deportes que impliquen control de distancias'),
  ('cuestionarios', 'aprendizaje', 'Visión y aprendizaje', null, 'Signos y síntomas que pueden indicar un problema visual en la época escolar.', 20, true, '> Si tienes alguno de estos síntomas te aconsejamos una evaluación de procesamiento visual.
## ¿Qué te ocurre?
- Se queja de visión borrosa
- Se frota los ojos frecuentemente
- Dice que se le cansan los ojos
- Tiene dolores de cabeza cuando lee o escribe
- Tuerce algún ojo
- Se tapa un ojo cuando lee o escribe
- Retraso o ausencia de lectura
- Mueve la cabeza excesivamente al leer
- Pierde el lugar de lectura, se salta líneas al leer
- Usa el dedo al leer
- Problemas de velocidad lectora
- Comprensión lectora baja
- Cortos periodos de atención
- Confunde palabras que empiezan de forma similar
- Dificultad para reconocer letras, palabras o formas simples
- Se acerca mucho al papel
- Posturas raras en la mesa
- No puede distinguir entre la idea principal y los detalles que no son importantes
- Problemas para aprender conceptos básicos de matemáticas, tamaño, magnitud y posición
- Problemas para visualizar lo que lee
- Problemas con conceptos matemáticos
- Pobre representación visual del material presentado
- Escritura y dibujo descuidado
- No se mantiene sobre la línea
- Pobre habilidad para copiar
- Dificultad en actividades físicas que impliquen cálculo de distancias
- Puede responder oralmente pero no por escrito
- Problemas para aprender derecha e izquierda
- Invierte letras y palabras
- Dolores de cabeza o náuseas relacionadas con los deberes'),
  ('cuestionarios', 'test-escolar', 'Test rápido para familias', null, 'Test de signos y síntomas para saber si la visión puede estar dificultando el aprendizaje de tu hijo.', 30, true, '> Entre 3 y 5 respuestas afirmativas indican que la visión puede no estar favoreciendo el aprendizaje: te aconsejamos una evaluación de procesamiento visual.
## Marca lo que observes
- Su hijo se aproxima mucho para leer o escribir
- Su hijo se frota los ojos con frecuencia
- Mueve la cabeza cuando se encuentra leyendo o escribiendo
- Tiene visión doble o borrosa al leer
- Su hijo refiere dolores de cabeza al terminar el día
- Invierte letras o palabras
- Confunde letras
- Su hijo cuando lee acompaña la lectura con el dedo
- Vocaliza cuando lee en voz baja
- Mantiene cortos periodos de atención
- Cuando lee se salta letras o palabras, renglones
- Comprensión de lectura baja
- Necesita su hijo una cantidad excesiva de tiempo para realizar las tareas
- Se opone a leer o escribir
- Coordinación en general mala'),
  ('cuestionarios', 'postura', 'Visión y postura', null, 'Síntomas que nos dicen que tu visión puede estar interfiriendo en tu postura.', 40, true, '> Si tienes algunos de estos síntomas puede que tu sistema visual y tu postura no estén en equilibrio. Pide cita para una evaluación de eficacia visual más postura.
## Dolor de cabeza
- Cefalea
- Migraña
## Desequilibrio
- Vértigo
- Mareo
- Desequilibrio momentáneo
- Caídas frecuentes
## Perturbación cognitiva
- Dislexia
- Disgrafía
- Dislalia
- Déficit de atención
## Perturbación sensorial
- Escotomas visuales
- Sensación de falso movimiento
- Diplopia monocular
- Sordera de percepción
## Perturbación de la localización espacial
- Localización egocéntrica incorrecta
- Deformación del espacio
- Percepción incorrecta de la verticalidad
- Dificultad en reconocer la izquierda y la derecha
- Dificultad para conducir en autopistas pero no en carreteras
- Incomodidad al estar en centros comerciales
## Déficit de localización corporal
- Muerde la lengua, los labios o las mejillas
- Choca con las mesas, las sillas o las puertas
- Camina torcido
- Tropieza con los propios pies
- Se le caen los objetos de las manos con facilidad
## Síntomas digestivos
- Vómitos y náuseas
## Descoordinación motora
- Dificultad en respetar las líneas
- Dificultad en los trabajos manuales
- Dificultad en los dibujos
- Descoordinación oculomotora
## Déficit de convergencia ocular
- Rechaza la lectura
- Se le mueven las palabras
- Se cansa al realizar trabajos de cerca
- Astenopía visual'),
  ('cuestionarios', 'traumatismo', 'Después de un traumatismo', null, 'Signos visuales que podrían aparecer después de sufrir un traumatismo.', 50, true, '> Cuando una habilidad sensorial como la visión se altera, no es tan fácil detectarlo. Cuéntaselo a tu profesional.
## Signos visuales
- Mareos
- Inestabilidad
- Migrañas
- Visión doble
- Visión borrosa
- Sensibilidad a la luz
- Pérdida de contraste en los colores
- Pérdida del campo visual
- Dificultad de concentración
- Problemas de lectura
- Juicio espacial/percepción de profundidad reducidos
- Dolores de cuello al realizar posturas de cabeza anómalas para poder ver bien'),
  ('cuestionarios', 'vision-3d', 'Visión en 3D', null, 'Dificultades diarias que pueden hacer sospechar que algo no está bien en tu visión en 3D.', 60, true, '> Si has notado algún síntoma, te invitamos a nuestra consulta para realizar un examen visual completo donde se valore la visión en 3D.
## ¿Qué te ocurre?
- No aprecias diferencia alguna cuando ves películas en 3D
- Te mareas o ves borroso cuando ves una película en 3D
- Tienes dificultades de coordinación para practicar deportes de pelota
- Empiezas a tener visión doble
- Evitas la lectura
- No puedes leer o escribir bien porque te fatigas
- Empiezas a ver los textos borrosos
- Te dan dolores de cabeza
- Empiezas a tener tortícolis'),
  ('blog', 'el-progreso-de-las-lentes-de-contacto', 'El progreso de las lentes de contacto', 'lentilla-reflejo', 'Durante los últimos años estamos viviendo una era de transformación en lentes de contacto, el motor de la innovación es conseguir una mayor comodidad en el porte, sin renunciar a la salud ocular, adaptándose a cada tipo de paciente y cada necesidad.', 10, true, 'Los lentes de contacto inteligentes tendrán muchos usos en el progreso de la tecnología y que solo necesita ser adaptado correctamente a lentes de contacto.
El equipo de Augevisión acudió al Congreso de Contactología de Esencia, evidencia y evolución de la contactología que tuvo lugar en Almería el pasado mes de Octubre que abordó distintos avances en las lentes de contacto. En Augevisión, se realiza una evaluación completa sobre la superficie ocular, el tipo de lágrima y se estudian las diferentes opciones que existen para cada paciente, así optimizar las horas de uso de las lentillas, la calidad visual y el confort. Existen diferentes tipos de lentes de contacto, diseñadas para cubrir las necesidades especiales para cada defecto visual, pero en este blog vamos a hablar sobre las nuevas innovaciones y hacia dónde van las investigaciones sobre lentes de contacto.
## Una realidad
### Lentes esclerales personalizadas
Las lentes de contacto esclerales multifocales son utilizadas para corregir la presbicia o vista cansada donde hace unos años era casi impensable. Se pretende conseguir con estas lentes establecer patrones de adaptación que determinan que diseño de lente es mejor para cada paciente, personalizando cada lente de contacto para cada usuario, puesto que los pacientes présbitas suelen ser pacientes con córneas irregulares o pacientes con ojo seco al que el uso de lentillas le irrite la córnea.
### Ortoqueratología u orto-k para hipermétropes y astígmatas
Orto-k es un método cada vez más común que consiste en la reducción o eliminación temporal de los efectos de la visión. Es un tratamiento reversible y seguro, que permite compensar tu graduación mientras duermes. Este tratamiento permite tener una buena visión durante todo el día sin necesidad de someterse a cirugía, ni utilizar gafas. Casualmente la ortoqueratología se inició para un único tratamiento, corregir la miopía, pero actualmente con los nuevos avances es utilizado tanto en hipermetropía como astigmatismo hasta un cierto límite de graduación.
### Lentes para el control de la miopía
Durante la edad escolar se pueden encontrar casos en que la miopía está desarrollándose a una velocidad no deseada, debido al estrés que sometemos nuestro sistema visual. Numerosos estudios demuestran que diseños especiales como la ortoqueratología, las lentes de contacto con enfoque periférico y las lentes de contacto bifocales de anillo concéntrico son uno de los tratamientos para el control de la miopía.
### Lentes progresivas para niños
Los niños se quejan de dolores de cabeza, visión borrosa y fatiga pueden sufrir de una incapacidad para cambiar su enfoque de su escritorio a la pizarra en el aula. Las lentes progresivas su parte superior está ideada para permitir una visión óptima en el plano lejano, la intermedia para ofrecer buena visión en la zona media y la inferior para proporcionar nitidez en el plano cercano.
## En estudio
### Lentes de contacto blandas fotocromáticas
Salir a la luz del sol brillante puede ser un infierno cuando se usan lentes de contacto, que tienden a hacer que muchas personas sean ultrasensibles a la luz fuerte. Ahora, gracias a la aprobación de lentes de contacto reactivos a la luz por parte de la Dirección de Alimentos y Medicamentos de EE.UU. (FDA) es posible que ya no tengamos que tener ojos llorosos mientras buscamos nuestras gafas de sol. La FDA aprobó lentes de contacto blandos fotocromáticos que se oscurecen automáticamente cuando se exponen a la luz ultravioleta.
### Lentes de contacto como sensores de glucosa
La Diabetes es uno de los trastornos metabólicos más comunes a nivel mundial. El método estándar de control de la diabetes es mediante un dispositivo conocido como glucómetro que, a través de una aguja, transfiere la sangre y realiza una lectura del nivel de glucosa en ésta. Se ha estudiado la posibilidad de analizar otros fluidos corporales como alternativa para la medida de glucosa en sangre, siendo la lágrima el más aceptado. Por ello, se ha pensado en el uso de lentes de contacto, pues se encuentran de manera permanente en contacto con la lágrima. El diseño de este tipo de LC se basa en un sensor de glucosa miniaturizado situado entre las dos capas de hidrogel que componen la lente.
### Lentes oculares como sensores de presión intraocular
El glaucoma es una de las principales causas de pérdida de visión en el mundo. Esta enfermedad, cuyo síntoma principal es el aumento de la Presión Intraocular (PIO). Actualmente se ha desarrollado otro método menos invasivo para el control de este parámetro, una LC hidrofílica con un sensor incorporado capaz de detectar cambios de la presión intraocular.
### Liberación de fármacos oculares
Los lentes de contacto como vehículos para la administración de fármacos serían particularmente útiles para las enfermedades crónicas que requieren tratamiento terapéutico a largo plazo, tales como el glaucoma, la degeneración macular relacionada con la edad, ojos secos, las alergias y la inflamación crónica. La tasa de liberación del fármaco podría ser controlada mediante la alteración de las propiedades de la película de polímero y la lente utilizando un proceso de infusión.
## El futuro
### Lentes con cámara
Realizar fotografías tan solo pestañeando es otro de los retos que Google se ha planteado conseguir en un futuro no tan lejano. Este invento consistiría en una microcámara instalada en una lentilla, que iría vinculada a un Smartphone o una tablet de manera inalámbrica. Además de tomar imágenes, esta lente inteligente podría llegar a tener múltiples usos innovadores que facilitarían la vida a personas invidentes o con la visión muy deteriorada, quienes “podrían cruzar de manera autónoma una calle ya que las lentes podrían saber si un coche se aproxima y avisar al invidente mediante señales acústicas del teléfono”, por ejemplo.
### Lentes que imitan la pantalla de una computadora
Científicos estadounidenses y finlandeses han puesto en marcha un proyecto por el que tienen como objetivo crear unas lentes que proyecten imágenes. Según los precursores de la iniciativa, se trata de “un primer paso en el camino para conseguir transmitir información en tiempo real directamente a nuestro campo visual, sin necesidad de cables”. Este prototipo ya ha sido probado en conejos, para determinar si posee algún defecto perjudicial para la visión. Las pruebas realizadas no produjeron ningún daño ni en la córnea ni en ninguna zona del ojo del animal, ni abrasión visible.
> La contactología se encuentra en constante auge debido al avance científico y tecnológico, que permite brindar a los pacientes nuevas alternativas para corregir sus deficiencias visuales y hacer su vida cotidiana más cómoda.'),
  ('blog', 'aprende-a-ver', 'Aprende a ver. Ver bien para aprender', 'cuaderno', 'A lo largo del curso escolar, a muchos padres se les plantea la siguiente cuestión: ¿por qué mi hijo está teniendo tantas dificultades para aprender?. Es el llamado fracaso escolar, muchas veces asociado a problemas visuales.', 20, true, 'Según los expertos alrededor de un 74% de los niños con problemas de aprendizaje tienen desordenes visuales ya que el 80% de la información que recibimos entra por los ojos, por ello, los problemas visuales pueden ser unas de las principales causas que un niño puede tener a la hora de escribir o leer. Podemos encontrar estudios donde se indica que aproximadamente 1 de cada 4 niños son mal diagnosticados o no diagnosticados. Estos problemas llevan a menudo a fracaso escolar, frustración, aislamiento, enfado o baja autoestima. Afectando al rendimiento escolar, deportivo y a su vida. La atención del niño en la escuela y su capacidad para responder a las demandas escolares dependen en gran medida de la visión. Su aprendizaje escolar se basa fundamentalmente en el uso del sentido de la vista. No solo la miopía, la hipermetropía o el astigmatismo pueden afectar el rendimiento escolar si no han sido correctamente diagnosticados y corregidos. Existen otros aspectos de la visión que afectan las habilidades que necesitan los niños en la escuela.
## Algunos de ellos
### Problemas de enfoque
No permiten al niño cambiar rápidamente el foco de la pizarra al libro o viceversa.
### Dificultad para usar ambos ojos al mismo tiempo
Esto obliga a realizar un excesivo esfuerzo y obstaculiza el proceso de información visual.
### Dificultad para controlar los movimientos de los ojos
Problema que se manifiesta en pérdidas de lugar durante la lectura, comprensión pobre o necesidad de usar el dedo para leer.
Estos problemas para procesar la información visual, representan grandes obstáculos en la escuela para los niños que los sufren. El niño que no ha desarrollado adecuadamente estas habilidades suele tener problemas en la lectura, escritura, matemáticas, a la hora de razonar y pensar, en los deportes o incluso en las relaciones sociales con otros niños. Algunos niños con problemas visuales asociados a problemas de aprendizaje se pueden beneficiar del uso de lentes para cerca o de programas de terapia visual.
La visión en los seres humanos es un proceso complejo. Una buena visión no se mide solamente por la agudeza visual, sino que intervienen muchos otros factores, que convierten la visión en una destreza aprendida durante el desarrollo del niño y que lo capacita para obtener información, identificarla, interpretarla y comprenderla. Es un proceso que integra la información sensorial y motora generada por el cerebro y el cuerpo, dando significado y dirigiendo los movimientos del cuerpo.
Los padres de familia deben concienciarse de que no es suficiente (aunque necesario) que sus niños tengan los ojos estructuralmente sanos, sino que deben estar seguros de que su sistema visual funciona con el rendimiento adecuado.
En otras palabras, no es suficiente que el niño vea las letras más pequeñas a una gran distancia, sino que sea capaz de interpretar lo que ve y comprender el significado de lo que observa.
En el proceso de la visión intervienen procesos motores, ópticos y sensoriales que deben desarrollarse de forma coordinada y precisa. En condiciones normales, el proceso de la visión de un objeto depende de su localización en el espacio en relación con el entorno y con nuestro cuerpo.
La función visual, es pues, un proceso que se aprende y por ello, puede reeducarse por medio de terapias visuales optométricas.
## Habilidades visuales esenciales para el aprendizaje
- Agudeza visual.
- Control de movimientos oculares.
- Habilidad de enfoque.
- Coordinación ocular.
- Coordinación ojo-mano.
- Conceptos direccionales.
- Percepción visual de formas.
- Memoria visual - Visualización.
## Test de signos y síntomas
- Su hijo se aproxima mucho para leer o escribir.
- Su hijo se frota los ojos con frecuencia.
- Mueve la cabeza cuando se encuentra leyendo o escribiendo.
- Tiene visión doble o borrosa al leer.
- Su hijo refiere dolores de cabeza al terminar el día.
- Invierte letras o palabras.
- Confunde letras.
- Su hijo cuando lee acompaña la lectura con el dedo.
- Vocaliza cuando lee en voz baja.
- Mantiene cortos periodos de atención.
- Cuando lee se salta letras o palabras, renglones.
- Comprensión de lectura baja.
- Necesita su hijo una cantidad excesiva de tiempo para realizar las tareas.
- Se opone a leer o escribir
- Coordinación en general mala.
Para poder saber si su hijo tiene este tipo de problemas dejamos un test rápido de síntomas y signos donde si ha contestado entre 3 ó 5 preguntas afirmativas, debería considerar que la visión de su hijo no está favoreciendo a su aprendizaje, por lo que le aconsejamos una evaluación de procesamiento visual. En Augevisión somos especialistas en eso, no dude en consultarnos.'),
  ('blog', 'ortoqueratologia-mientras-duermes', 'Ortoqueratología: corrige tu visión mientras duermes', 'lentilla-mano', 'Las lentes orto-k son una alternativa a la cirugía ocular en muchos casos. Y no solo cuando se trata de adultos; especialmente se recomiendan a muchos niños y adolescentes para frenar la evolución de la miopía.', 30, false, '## ¿Qué es la ortoqueratología u orto-k?
Orto-k es un método cada vez más común que consiste en la reducción o eliminación temporal de los efectos de la visión. Es un tratamiento reversible y seguro, que permite compensar tu graduación mientras duermes. Este tratamiento permite tener una buena visión durante todo el día sin necesidad de someterse a cirugía ni utilizar gafas. Casualmente se trata la miopía, aunque también es utilizado tanto en hipermetropía y astigmatismo.
## ¿Cómo funciona el tratamiento de ORTO-K?
Se trata de unas lentillas semirrígidas que moldean mínimamente la capa más externa de la córnea, imperceptible para el usuario. De manera que como la córnea es flexible, esta mantiene hasta 72 horas la forma que se le ha dado, por lo que el problema visual desaparece.
- Ponte las lentes orto-k antes de ir a dormir. Son cómodas y apenas las notarás, y lo mejor de todo es que sus resultados se aprecian en los primeros días.
- ¡Descansa! Quizá te cueste un tiempo adaptarte si ya has usado durante mucho tiempo lentes de contacto convencionales. Eso sí, al apreciar los cambios y disfrutar de mayor libertad durante el día, verás que no tienen nada que ver.
- Al despertar, quítate las lentes orto-k. Tu córnea ya tiene la forma ideal para que el resto del día disfrutes de buena visión.
- Disfruta de días sin gafas ni lentillas. Vive sin preocupaciones de métodos correctivos hasta que llegue la noche.
## ¿Para quién está indicado la ortoqueratología?
- Personas que quieran ver todo el día, sin gafas ni lentes de contacto.
- Niños y adolescentes en el control del aumento de la miopía.
- Profesionales que necesiten una visión con una graduación acotada.
- Deportistas cuando el uso de gafas o lentes de contacto le dificulta la práctica del deporte.
- Personas con miopía, hipermetropía o astigmatismo.
- Para aquellos que deseen una visión libre y natural.
En general serán casos adecuados para realizar la terapia refractiva:
- Miopes hasta -6.00D.
- Astigmatismo hasta -1.75D.
## ¿Cuáles son las contraindicaciones de la ortoqueratología?
- Inflamaciones o infecciones en la córnea, conjuntiva o párpados.
- Déficit de la producción lagrimal.
- Hipoestesia corneal.
- Inmunodeficiencias.
- Estar tomando medicación que pueda interferir en el uso de las lentes de contacto, tales como antihistamínicos, diuréticos o tranquilizantes.
- Pacientes sometidos a ambientes con mucha contaminación o personas que se maquillen los ojos con exceso.
- Pacientes que no se comprometan a cumplir las normas de utilización y de limpieza de las lentes de contacto indicadas.
## ¿Se puede controlar el aumento de la miopía mediante la ortoqueratología?
El control de miopía es el conjunto de trabajos que se realizan para frenar las miopías altamente crecientes y progresivas, presente en algunos casos de niños, niñas y jóvenes. La miopía es un defecto visual que se caracteriza por presentar una visión borrosa en la visión lejana y una más o menos adecuada visión cercana. Se produce bien como consecuencia de que el globo ocular es demasiado largo, o bien como consecuencia de una curvatura corneal excesiva. Entre los 8 y los 12 años de edad, se pueden encontrar casos en que la miopía está desarrollándose a una velocidad no deseada. Suelen ser casos donde es probable que los padres tengan precedentes en el desarrollo de esta enfermedad. Por todo ello, los tratamientos de control de miopía son cada vez más importantes para que el paciente no alcance una futura miopía magna. Una miopía severa puede provocar problemas importantes y mucho más preocupantes. Gracias a la ortoqueratología se puede ejercer un control de la miopía superior al que anteriormente se pensaba que realizaban unas gafas tradicionales.'),
  ('blog', 'mas-informatizado-mas-miopizado', 'Un mundo más informatizado pero más miopizado', 'gafas', '¿Tu hijo es miope? Actualmente la miopía es considerada una pandemia por la OMS y se estima que en 2050 la mitad de la población mundial será miope.', 40, true, 'Según el estudio “La prevalencia de la miopía entre los jóvenes en España”, llevado a cabo este año por la Asociación Visión y Vida presenta que las nuevas generaciones presentan más dioptrías que las anteriores generaciones y que de cada 10 universitarios, 6 son miopes.
La miopía es un problema global. La creciente prevalencia y los riesgos de la patología ocular que amenaza la vista asociada con miopía están bien documentados. Para el año 2050, se prevé que la mitad de la población mundial tendrá miopía, con casi mil millones de personas con alto riesgo de patología ocular que amenaza la vista. La miopía es uno de los trastornos oculares más comunes del mundo. La prevalencia de la miopía es alrededor del 30-40% en adultos de Europa y EE.UU. Hasta el 80% en la población asiática, en especial en China. La incidencia y prevalencia de la miopía va en aumento. Algunos niños que desarrollan miopía presentan un avance sostenido de la miopía a lo largo de los años escolares, incluso en la secundaria. Se estima que el 60% de los jóvenes tienen miopía. La prevalencia de la miopía entre los jóvenes en España en 2018, arrojó que el 46,2% de las mujeres y el 33,7% de los hombres universitarios son miopes. Hay muy poca evidencia sobre los beneficios y los riesgos a largo plazo de los tratamientos disponibles para el control de la miopía, o el efecto sobre la progresión de la miopía después de la interrupción del tratamiento.
## Clasificación de la gravedad de la miopía
Los miopes al igual que todos los errores refractivos se miden en dioptrías (D). La gravedad de la miopía normalmente se mide en categorías como:
- Miopía leve: -0.25 y -3.00D
- Miopía moderada: -3.00 y -6.00D
- Miopía alta: >-6.00D.
## Incremento de la miopía
La miopía se incrementa en jóvenes debido a 3 causas principales:
- El uso de las pantallas desde edad temprana.
- El mal cuidado de la postura o higiene visual.
- El ritmo de vida actual, con pocas horas dedicadas al aire libre y mucho estudio o reclusión en espacios cerrados.
## Técnicas para ayudar a cuidar la salud visual de los más jóvenes
- Fomentar la realización de entre 2-3 horas de actividades al exterior, como: estar en la playa, jugar al fútbol, estar en el campo o montar en bicicleta.
- La mejora de la miopía con el aire libre se logra por la recepción de luz solar, ya que se estimula la liberación de dopamina en la retina, lo que permite bloquear, detener o retrasar el crecimiento axial del ojo que es lo que causa la miopía.
- Reducir el número de horas en los que los jóvenes disfrutan de sus juegos con pantallas u otro tipo de pantallas que obligan a forzar la visión próxima y, como consecuencia, aumento de la miopía.
- Practicar técnicas de relajación del ojo. Son principalmente el pestañeo, tomar un descanso de 20 segundos mirando al horizonte cada 20 minutos mirando a una distancia próxima o bien adquirir una postura y una distancia de trabajo correcta. Lo recomendable cuando estamos trabajando o estudiando es estar a unos 80cm. de distancia juntos con una posición de la espalda recta.
## Qué puedo hacer con respecto al avance de la miopía
Lo mejor que puede hacer para ayudar a frenar el avance de la miopía de su hijo es programar exámenes oculares anuales a fin de que el profesional de la visión pueda controlar cuánto están cambiando sus ojos y a qué velocidad. A menudo, los niños con miopía no se quejan de su vista, por lo que asegúrese de programar exámenes anuales aun si ellos afirman ver bien. Si los ojos de su hijo están cambiando a gran velocidad o en forma regular, consulte a su profesional de la salud sobre los lentes de contacto ortoqueratológicos o sobre otras medidas para el control de la miopía para reducir el avance de este trastorno. En los próximos blogs explicaremos las diferentes técnicas para el control de la miopía y otros defectos refractivos.'),
  ('blog', 'ver-en-3d', 'Ver en 3D: disfunciones visuales relacionadas', 'ojo-medida', 'Cuando miramos un objeto lejano sobre un fondo, somos capaces de percibir el espacio que hay en medio, la visión en 3D es la responsable de ello. Sin embargo, una de cada veinte personas ve el mundo como si fuese plano.', 50, true, 'Muchas ni siquiera son conscientes de ello, pero con una adecuada terapia pueden ver el mundo en tres dimensiones.
Existen determinados problemas visuales en la población bastante frecuentes que impiden percibir el efecto 3D, incluso provocando visión doble y mareos.
La visión binocular y la visión en 3D es una capacidad que nos permite ver en 3 dimensiones, calcular las distancias y situar los objetos. Para ello es necesaria una buena coordinación de ambos ojos.
Sin embargo hay casos en los que los ojos no trabajan conjuntamente y las imágenes no se fusionan. Como es el caso del estrabismo, la ambliopía y otras disfunciones visuales.
El estrabismo es una alteración de la visión binocular que se produce cuando existe una pérdida del paralelismo de los ojos, es decir, cuando un ojo dirige la mirada hacia un punto del espacio, el otro se desvía a una dirección diferente.
Dentro de las disfunciones visuales que afectan a la visión binocular son insuficiencia de acomodación, exceso de acomodación, insuficiencia de convergencia, exceso de convergencia y espasmo acomodativo.
## Disfunciones de la visión en 3D
Se trata de una anomalía más común de lo que parece: varios estudios estiman que alrededor de un 15% de la población tiene algún tipo de problema para ver bien en 3D, es decir para percibir la profundidad de lo que observamos.
Lo curioso es que algunas personas no saben que tienen esta disfunción visual porque, obviamente, nunca vieron de otra manera. Sería algo parecido a ser daltónico y no saberlo.
Las personas con problemas en su visión en 3D no logran captar imágenes perfectas en profundidad, relieve y tridimensionalidad, lo cual puede acarrear problemas a la hora de realizar actividades como:
Conducir, deportes, videojuegos, películas en 3D, leer, alcanzar y agarrar objetos, caminar y evitar obstáculos. También puede realizarlas pero con una demanda mayor y pagando un precio físico y anímico muy grande.
Estas son algunas de las dificultades diarias que te pueden hacer sospechar que algo no está bien:
- ¿No aprecias diferencia alguna cuando ves películas en 3D?, te mareas o ves borroso cuando ves una película en 3D.
- Tienes dificultades de coordinación para practicar deportes de pelota.
- Empiezas a tener visión doble.
- Evitas la lectura.
- No puedes leer o escribir bien porque te fatigas.
- Empiezas a ver los textos borrosos.
- Te dan dolores de cabeza.
- ¿Empiezas a tener tortícolis? (esto se debe a una compensación postural para evitar la visión doble).
## Test para saber si tenemos una buena visión en 3D
Existen diversos test específicos para valorar las diversas opciones de tratamiento, puesto que se trata de una gran anomalía visual. Es una prueba clínica llamada «Lang 2» que vale para detectar los casos más graves de falta de binocularidad.
Desde nuestro centro de optometría en Málaga te recomendamos que si has notado algún síntoma de los citados o algún otro tipo de anomalía que sospeches que tu visión en 3D se encuentra reducida, te invitamos a nuestra consulta para realizar un examen visual completo donde se valore todos los tipos de visión en 3D.
## ¿Se puede recuperar la visión en 3D?
Con entrenamientos y ejercicios adecuados se consigue un porcentaje de mejora muy elevado.
En cualquier caso es el especialista quien debe valorar, según el problema base existente y el grado de afectación, para saber qué tipo de medidas deben tomarse para tratar de resolver o mejorar el problema de una mala visión en 3D. En nuestro centro de Terapia Visual “Augevisión” en Málaga tenemos las herramientas necesarias para diagnosticar y tratar estos tipos de problemas visuales.
La neurocientífica Susan R. Barry explica en su libro “Ver en Estéreo” como perdió al poco de nacer la capacidad de ver en 3 dimensiones y según todos los médicos a los que consultó siendo ya adulta, no podría recuperarla; a la luz de la evidencia disponible hasta entonces, esa habilidad, llamada ‘visión en 3D’, solo se podía adquirir a muy temprana edad; después de ese «período crítico», las neuronas implicadas en el proceso sencillamente ya no podrían adquirir la función binocular. Sin embargo, Susan perseveró y a las puertas de la cincuentena, se puso en manos de una optometrista que a través de un eficaz programa de sesiones de terapia visual, logró que Susan recobrara la dimensión perdida. Ver en 3D es el fascinante relato en primera persona de ese viaje hacia una nueva forma de percibir el mundo. Ver en 3D no es algo esencial, pero Barry dice que le cambió la vida y muchos de nuestros pacientes opinan lo mismo.
> Tenemos dos ojos, pero una sola visión del mundo. Susan Barry'),
  ('blog', 'sagrario-ortigosa', 'Sagrario Ortigosa, fundadora y directora de Augevisión', 'cordon-de-brock', 'Para quien no me conozca, me presento, soy Sagrario Ortigosa Meléndez diplomada 15742, fundadora y directora de Augevisión, centro de optometría y terapia visual.', 60, true, '## Carrera profesional de Sagrario Ortigosa: Augevisión
Diplomada en óptica y optometría por la Universidad de Granada. Comencé mi andadura profesional por el mundo de la óptica, después estuve en un centro de terapia para finalmente dar vida a mi propio centro, Augevisión.
Inquieta desde mis comienzos, comencé haciendo un experto en optometría clínica Avanzada por la UEM, pero me supo a poco y me trasladé a Madrid donde realicé, de forma presencial, un máster en optometría clínica y terapia visual por el Centro de optometría internacional, gracias a ellos comenzó mi pasión por la optometría y la terapia visual.
A este máster le siguió el Curso de Alta Especialización en Optometría y Terapia Visual, impartido por Dr. Robert Sanet, CEU Universidad San Pablo, y después de éste ya no podía parar mi pasión por esta profesión que me hace estar en continua formación.
Cursos de especialista en visión infantil, integración de reflejos primitivos, diagnóstico y tratamiento de problemas de desarrollo Neurofuncional, Especialista en tratamiento de traumatismos craneoencefálicos y fototerapia de luces. Sin olvidarnos multitud de cursos de Adaptación de lentes de contactología especiales, ortoqueratología, control de miopía, contactología infantil.
No suficiente con todo esto y consciente de que mis pacientes necesitan un tratamiento global y multidisciplinar este año me he especializado en Posturología Clínica por el Centro Philippus Thuban.
Socia Clínica de la Sociedad Internacional de Optometría del Desarrollo y el Comportamiento (SIODEC).
Involucrada en el trabajo y la formación de la Optometría y la Terapia Visual desde el 2007. Directora del Centro de Optometría Augevisión desde 2016, donde puedo desarrollar mi pasión de forma global y multidisciplinar.'),
  ('blog', 'higiene-visual', 'Higiene visual', 'foroptero', 'La higiene visual consiste en un conjunto de normas, fáciles de seguir, destinadas a controlar los factores que pueden provocar un efecto nocivo sobre la visión.', 70, true, 'Las normas de higiene visual ayudan a mejorar los problemas visuales y, aunque no los resuelven totalmente, sí que contribuyen a tener un mejor rendimiento y una menor fatiga visual.
## Buenos hábitos
- Habitación bien iluminada y sin sombras.
- Mesas de estudio o trabajo frente a espacios abiertos.
- Descansar cada hora.
- Fomentar la lectura.
- Dieta bien equilibrada e hidratada.
## Malos hábitos
- Leer acostado.
- Mesa de estudio desordenada.
- Tener reflejos de las pantallas.
- Tener sombras al leer.
- Ver la TV con la luz apagada.
## Recomendaciones durante la lectura y escritura
### Postura
Recomendamos sentarse correctamente. Los pies deben tocar el suelo, las piernas dobladas en ángulo recto y la espalda debe tocar el respaldo.
### Distancia de trabajo
Una buena y fácil referencia es la distancia que hay entre el codo y el extremo del dedo pulgar.
### Mobiliario
En el caso de los niños, hay que tener presente que éstos necesitan muebles adecuados para su tamaño. La silla debe poderse regular en altura. Idealmente, optar por una mesa con una inclinación de unos 20º o un atril.
### Iluminación
La iluminación no debe ser ni demasiado fuerte ni demasiado floja: nos debemos sentir cómodos y trabajar sin reflejos sobre el papel.
### Descansos
Si se está cansado o somnoliento es poco recomendable que se realice un trabajo que requiera de atención visual de cerca. Cuando se esté mirando de cerca durante un cierto tiempo se han de hacer descansos periódicos. Recomendamos hacerlo durante 20 segundos cada 20 minutos de trabajo a una distancia de más de 6 metros.
### Ambiente
Una habitación bien aireada y a temperatura normal hará que estudiar sea más confortable.
## Síntomas de una mala higiene visual
- Fatiga visual.
- Cefaleas.
- Enrojecimiento ocular.
- Picor.
- Visión borrosa.
- Escozor.
Ante la aparición de síntomas de fatiga visual es aconsejable acudir al especialista para valorar el origen del cuadro e indicar el tratamiento más adecuado en cada caso.
> Una buena higiene visual es un requisito indispensable para el cuidado de nuestros ojos.'),
  ('preguntas', 'que-es-la-terapia-visual', '¿Qué es la terapia visual?', null, '', 10, true, 'Un programa de procedimientos individualizados para eliminar o mejorar las habilidades visuales y la integración de dichas habilidades con el resto de los sentidos.'),
  ('preguntas', 'en-que-consiste-la-optometria-comportamental', '¿En qué consiste la optometría comportamental?', null, '', 20, true, 'La optometría es la ciencia que estudia el desarrollo y el funcionamiento del sistema visual. La optometría comportamental es una filosofía de trabajo dentro de la optometría. En la optometría comportamental o del desarrollo estamos dedicados al cuidado de la visión desde el punto de vista de su desarrollo y su organización, enmarcada en un contexto global y multidisciplinar.'),
  ('preguntas', 'puedo-hacer-terapia-visual-si-soy-adulto', '¿Puedo hacer terapia visual si soy adulto?', null, '', 30, true, 'La terapia visual no tiene edad, gracias a la plasticidad cerebral. Sí que requiere constancia, dedicación y motivación, más que en edades tempranas.'),
  ('preguntas', 'que-es-la-ambliopia', '¿Qué es la ambliopía?', null, '', 40, true, 'Se define como una disminución de agudeza visual, incluso con su mejor corrección, sin que haya justificación orgánica que la origine. Con afectación binocular siendo un problema monocular.'),
  ('preguntas', 'funciona-la-terapia-para-un-estrabismo', '¿Funciona la terapia para un estrabismo?', null, '', 50, true, 'Mediante la terapia visual potenciamos y trabajamos para que el paciente estrábico controle y sepa utilizar ambos ojos a la vez.'),
  ('preguntas', 'mi-hijo-tuerce-el-ojo-que-hago', 'Mi hijo tuerce el ojo, ¿qué hago?', null, '', 60, true, 'Si ya has descartado que tenga una patología ahora te toca rehabilitarlo mediante ejercicios de terapia visual.'),
  ('preguntas', 'puedo-hacer-orto-k-si-tengo-astigmatismo', '¿Puedo hacer orto-k si tengo astigmatismo?', null, '', 70, false, 'La ortoqueratología es un tratamiento de aplanamiento de la córnea mediante una lente rígida. En la actualidad si tienes menos de tres dioptrías de astigmatismo sí puedes realizar dicho tratamiento.'),
  ('preguntas', 'que-es-la-miopia', '¿Qué es la miopía?', null, '', 80, true, 'La miopía es un defecto refractivo que nos provoca no ver nítido de lejos.'),
  ('preguntas', 'que-puedo-hacer-para-que-no-me-aumente-la-miopia', '¿Qué puedo hacer para que no me aumente la miopía?', null, '', 90, true, 'Una evaluación de tu visión binocular para saber cómo es más correcto usar tu corrección de miopía.'),
  ('preguntas', 'cuantas-horas-debe-estar-mi-hijo-con-la-tableta', '¿Cuántas horas debe estar mi hijo con la tableta?', null, '', 100, true, 'Si tiene menos de tres años, cero. Si tiene más, debemos valorar cómo tiene todas las habilidades visuales y en función de eso dar la pauta.'),
  ('preguntas', 'puedo-hacer-ejercicios-para-que-me-disminuya-la-presbicia', '¿Puedo hacer ejercicios para que me disminuya la presbicia?', null, '', 110, true, 'Podemos hacer ejercicios para evitar que su progresión no sea rápida.'),
  ('preguntas', 'mi-hijo-va-mal-en-la-lectura-que-puedo-hacer', 'Mi hijo va mal en la lectura, ¿qué puedo hacer?', null, '', 120, true, 'Evaluar las rutas de entrada que participan en la actividad, visión y audición. No solo a nivel orgánico sino a nivel funcional.'),
  ('preguntas', 'gafas-o-lentillas', '¿Gafas o lentillas?', null, '', 130, true, 'Las lentillas no son sustitutas de las gafas, así que siempre que se use lentes de contacto se debe tener una gafa.'),
  ('preguntas', 'hay-ejercicios-para-rehabilitar-la-vision', '¿Hay ejercicios para rehabilitar la visión?', null, '', 140, true, 'Debes de acudir a un optometrista para que te evalúe y te cree un programa de ejercicios personalizados.'),
  ('preguntas', 'con-que-edad-le-hago-la-primera-revision-visual-a-mi-hijo', '¿Con qué edad le hago la primera revisión visual a mi hijo?', null, '', 150, true, 'A los 6 u 8 meses.'),
  ('preguntas', 'el-gateo-interfiere-en-la-vision', 'El gateo, ¿interfiere en la visión?', null, '', 160, true, 'Gracias al gateo desarrollamos patrones para aprender a controlar las distancias e ir ayudando al desarrollo de la visión binocular.'),
  ('equipo', 'sagrario-ortigosa', 'Sagrario Ortigosa', 'equipo-1', 'Directora Clínica', 10, true, 'Una profesional en continuo crecimiento, buscando siempre los mejores recursos para llevar a nuestros pacientes a su máximo potencial en la vida.
## Formación y experiencia
- Diplomada en Óptica y Optometría por la Universidad de Granada.
- Experta en Optometría Clínica avanzada por la UEM.
- Máster en Optometría Clínica y Terapia Visual por el Centro de Optometría Internacional.
- Curso de Alta Especialización en Optometría y Terapia Visual impartido por Dr. Robert Sanet y Pilar Vergara, CEU Universidad San Pablo.
- Terapeuta de Reflejos Primitivos y TMR.
- Formación Avanzada en Syntonic Optometry Phototherapy por el College Syntonic Optometry.
- Formación complementaria con multitud de cursos en Desarrollo Neurofuncional, Terapia Visual Comportamental y Contactología avanzada.
- Curso especialista en Posturología Clínica por el Real Centro Universitario Philippus Thuban.
- Desde 2016 dirige el Centro de Optometría Augevisión en Málaga donde desarrolla toda su actividad clínica en la actualidad.
- Socio Clínico y Directivo de la Sociedad Internacional de Optometría del Desarrollo y el Comportamiento (SIODEC).
- Miembro de CSO, EASO, BOAF y COVD.'),
  ('equipo', 'trinidad-ortigosa', 'Trinidad Ortigosa', 'equipo-2', 'Terapeuta Visual', 20, true, 'Encantadora, en crecimiento continuo para aportar a nuestras terapias siempre un toque fresco.
## Formación y experiencia
- Licenciada en arquitectura técnica e ingeniera de la edificación.
- Formación complementaria en curso de PNL.
- Terapeuta de Reflejos Primitivos y TMR.
- Especialista en Integración Visual Motora aplicada al deporte y al aprendizaje el método S.V.T.A.
- En formación con el curso oficial de Brain Gym Internacional.'),
  ('equipo', 'esther-narvaez', 'Esther Narvaez', 'equipo-3', 'Auxiliar', 30, true, 'Atenta y servicial, siempre dispuesta para tender una mano tanto a los pacientes como al equipo.
## Formación y experiencia
- Grado Superior de Óptica de Anteojería por el I.E.S Sierra Bermeja en Málaga.
- Curso de Técnico Asesor en Audiología.'),
  ('equipo', 'sonia-gonzalez', 'Sonia González', 'equipo-4', 'Óptica Optometrista', 40, true, '## Formación y experiencia
- Diplomada en Óptica y Optometría por la Universidad Politécnica de Cataluña.
- Máster en Optometría Clínica y Terapia Visual por el Centro de Optometría Internacional.
- Terapeuta de Reflejos Primitivos y TMR.
- Formación Avanzada en Syntonic.
- En continua formación sobre neurodesarrollo y terapia visual.
- Ponente en varios congresos de Terapia visual.
- Curso de Posturología por el IACES.
- Formación en Programación Neuro Lingüística (PNL).
- Formación en método S.V.T.A.
- Socia general de SIODEC.
- Dedicada a la terapia visual desde 2012.'),
  ('instalaciones', 'sala-de-espera', 'Recepción y sala de espera', 'sala-de-espera', '', 10, true, ''),
  ('instalaciones', 'sala-de-terapia', 'Sala de terapia visual', 'sala-de-terapia', '', 20, true, ''),
  ('instalaciones', 'sala-amplia', 'Espacio de trabajo abierto', 'sala-amplia', '', 30, true, ''),
  ('instalaciones', 'barra-de-equilibrio', 'Zona de movimiento y equilibrio', 'barra-de-equilibrio', '', 40, true, ''),
  ('instalaciones', 'sala-acristalada', 'Sala acristalada', 'sala-acristalada', '', 50, true, ''),
  ('instalaciones', 'sala-de-postura', 'Zona de evaluación postural', 'sala-de-postura', '', 60, true, ''),
  ('instalaciones', 'mesa-de-trabajo', 'Mesas de trabajo', 'mesa-de-trabajo', '', 70, true, ''),
  ('instalaciones', 'fachada', 'Fachada del centro', 'fachada', '', 80, true, '');

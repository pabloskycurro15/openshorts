
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "auditoria": {
                  Row: {
                    "accion": string,"actor": string,"actor_id": string | null,"categoria": string,"detalle": NonNullable<Json>,"entidad": string | null,"entidad_id": string | null,"id": number,"ocurrido_en": string,"paciente_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accion": string,"actor": string,"actor_id"?: string | null,"categoria": string,"detalle"?: NonNullable<Json>,"entidad"?: string | null,"entidad_id"?: string | null,"id"?: never,"ocurrido_en"?: string,"paciente_id"?: string | null
                  }
                  Update: {
                    "accion"?: string,"actor"?: string,"actor_id"?: string | null,"categoria"?: string,"detalle"?: NonNullable<Json>,"entidad"?: string | null,"entidad_id"?: string | null,"id"?: never,"ocurrido_en"?: string,"paciente_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"categorias": {
                  Row: {
                    "id": string,"nombre": string,"orden": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"nombre": string,"orden"?: number
                  }
                  Update: {
                    "id"?: string,"nombre"?: string,"orden"?: number
                  }
                  Relationships: [
                    
                  ]
                },"clinica": {
                  Row: {
                    "actualizado_en": string,"correo": string,"direccion": string,"facebook": string | null,"id": number,"instagram": string | null,"mapa": string | null,"movil": string | null,"telefono": string,"web": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"correo": string,"direccion": string,"facebook"?: string | null,"id"?: number,"instagram"?: string | null,"mapa"?: string | null,"movil"?: string | null,"telefono": string,"web"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"correo"?: string,"direccion"?: string,"facebook"?: string | null,"id"?: number,"instagram"?: string | null,"mapa"?: string | null,"movil"?: string | null,"telefono"?: string,"web"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"consentimientos": {
                  Row: {
                    "aceptado_en": string,"id": number,"paciente_id": string,"retirado_en": string | null,"tipo": Database["public"]['Enums']["tipo_consentimiento"],"valor": string | null,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aceptado_en"?: string,"id"?: never,"paciente_id": string,"retirado_en"?: string | null,"tipo": Database["public"]['Enums']["tipo_consentimiento"],"valor"?: string | null,"version": string
                  }
                  Update: {
                    "aceptado_en"?: string,"id"?: never,"paciente_id"?: string,"retirado_en"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_consentimiento"],"valor"?: string | null,"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "consentimientos_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consentimientos_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "resumen_pacientes"
      referencedColumns: ["id"]
    }
                  ]
                },"contenidos": {
                  Row: {
                    "actualizado_en": string,"actualizado_por": string | null,"creado_en": string,"cuerpo": string,"id": string,"imagen": string | null,"orden": number,"publicado": boolean,"resumen": string,"seccion": Database["public"]['Enums']["seccion_contenido"],"slug": string,"titulo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"creado_en"?: string,"cuerpo"?: string,"id"?: string,"imagen"?: string | null,"orden"?: number,"publicado"?: boolean,"resumen"?: string,"seccion": Database["public"]['Enums']["seccion_contenido"],"slug": string,"titulo": string
                  }
                  Update: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"creado_en"?: string,"cuerpo"?: string,"id"?: string,"imagen"?: string | null,"orden"?: number,"publicado"?: boolean,"resumen"?: string,"seccion"?: Database["public"]['Enums']["seccion_contenido"],"slug"?: string,"titulo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contenidos_actualizado_por_fkey"
      columns: ["actualizado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    }
                  ]
                },"cuestionarios": {
                  Row: {
                    "contenido_id": string | null,"creado_en": string,"creado_por": string | null,"id": string,"marcados": (string)[],"origen": string,"paciente_id": string,"titulo": string,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "contenido_id"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"id"?: string,"marcados": (string)[],"origen": string,"paciente_id": string,"titulo": string,"total": number
                  }
                  Update: {
                    "contenido_id"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"id"?: string,"marcados"?: (string)[],"origen"?: string,"paciente_id"?: string,"titulo"?: string,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cuestionarios_contenido_id_fkey"
      columns: ["contenido_id"]
isOneToOne: false
      referencedRelation: "contenidos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cuestionarios_creado_por_fkey"
      columns: ["creado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cuestionarios_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cuestionarios_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "resumen_pacientes"
      referencedColumns: ["id"]
    }
                  ]
                },"dispositivos": {
                  Row: {
                    "id": string,"plataforma": string,"token": string,"usuario_id": string,"visto_en": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"plataforma": string,"token": string,"usuario_id": string,"visto_en"?: string
                  }
                  Update: {
                    "id"?: string,"plataforma"?: string,"token"?: string,"usuario_id"?: string,"visto_en"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ejercicios": {
                  Row: {
                    "descripcion": string,"desde": string,"dias_semana": (number)[],"duracion_min": number,"id": string,"indicaciones": string,"instrucciones": string,"orden": number,"paciente_id": string,"repeticiones": number,"retirado_en": string | null,"titulo": string,"tratamiento_id": string,"veces_dia": number,"video_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "descripcion"?: string,"desde"?: string,"dias_semana"?: (number)[],"duracion_min": number,"id"?: string,"indicaciones"?: string,"instrucciones"?: string,"orden"?: number,"paciente_id": string,"repeticiones"?: number,"retirado_en"?: string | null,"titulo": string,"tratamiento_id": string,"veces_dia"?: number,"video_id"?: string | null
                  }
                  Update: {
                    "descripcion"?: string,"desde"?: string,"dias_semana"?: (number)[],"duracion_min"?: number,"id"?: string,"indicaciones"?: string,"instrucciones"?: string,"orden"?: number,"paciente_id"?: string,"repeticiones"?: number,"retirado_en"?: string | null,"titulo"?: string,"tratamiento_id"?: string,"veces_dia"?: number,"video_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ejercicios_tratamiento_id_paciente_id_fkey"
      columns: ["tratamiento_id","paciente_id"]
isOneToOne: false
      referencedRelation: "tratamientos"
      referencedColumns: ["id","paciente_id"]
    },{
      foreignKeyName: "ejercicios_video_id_fkey"
      columns: ["video_id"]
isOneToOne: false
      referencedRelation: "videos"
      referencedColumns: ["id"]
    }
                  ]
                },"equipo_paciente": {
                  Row: {
                    "desde": string,"paciente_id": string,"personal_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "desde"?: string,"paciente_id": string,"personal_id": string
                  }
                  Update: {
                    "desde"?: string,"paciente_id"?: string,"personal_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "equipo_paciente_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipo_paciente_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "resumen_pacientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipo_paciente_personal_id_fkey"
      columns: ["personal_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    }
                  ]
                },"observaciones": {
                  Row: {
                    "actualizado_en": string,"actualizado_por": string | null,"texto": string,"tratamiento_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"texto": string,"tratamiento_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"texto"?: string,"tratamiento_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "observaciones_actualizado_por_fkey"
      columns: ["actualizado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "observaciones_tratamiento_id_fkey"
      columns: ["tratamiento_id"]
isOneToOne: true
      referencedRelation: "tratamientos"
      referencedColumns: ["id"]
    }
                  ]
                },"pacientes": {
                  Row: {
                    "apellidos": string,"auge_accesorio": string | null,"auge_color": string | null,"avatar": string,"bloqueado_en": string | null,"correo": string,"creado_en": string,"id": string,"nombre": string,"notificaciones": boolean,"numero": string,"recordatorio": string | null,"usuario_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "apellidos": string,"auge_accesorio"?: string | null,"auge_color"?: string | null,"avatar"?: string,"bloqueado_en"?: string | null,"correo": string,"creado_en"?: string,"id"?: string,"nombre": string,"notificaciones"?: boolean,"numero": string,"recordatorio"?: string | null,"usuario_id"?: string | null
                  }
                  Update: {
                    "apellidos"?: string,"auge_accesorio"?: string | null,"auge_color"?: string | null,"avatar"?: string,"bloqueado_en"?: string | null,"correo"?: string,"creado_en"?: string,"id"?: string,"nombre"?: string,"notificaciones"?: boolean,"numero"?: string,"recordatorio"?: string | null,"usuario_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"personal": {
                  Row: {
                    "activo": boolean,"apellidos": string,"correo": string,"creado_en": string,"id": string,"nombre": string,"rol": Database["public"]['Enums']["rol_personal"]
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"apellidos": string,"correo": string,"creado_en"?: string,"id": string,"nombre": string,"rol": Database["public"]['Enums']["rol_personal"]
                  }
                  Update: {
                    "activo"?: boolean,"apellidos"?: string,"correo"?: string,"creado_en"?: string,"id"?: string,"nombre"?: string,"rol"?: Database["public"]['Enums']["rol_personal"]
                  }
                  Relationships: [
                    
                  ]
                },"realizaciones": {
                  Row: {
                    "completado_en": string,"ejercicio_id": string,"fecha": string,"id": string,"paciente_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completado_en"?: string,"ejercicio_id": string,"fecha": string,"id": string,"paciente_id": string
                  }
                  Update: {
                    "completado_en"?: string,"ejercicio_id"?: string,"fecha"?: string,"id"?: string,"paciente_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "realizaciones_ejercicio_id_paciente_id_fkey"
      columns: ["ejercicio_id","paciente_id"]
isOneToOne: false
      referencedRelation: "ejercicios"
      referencedColumns: ["id","paciente_id"]
    }
                  ]
                },"solicitudes_cita": {
                  Row: {
                    "cita_en": string | null,"comentario": string,"creada_en": string,"estado": Database["public"]['Enums']["estado_cita"],"franja": string,"id": string,"motivo": string,"paciente_id": string,"respuesta": string,"resuelta_en": string | null,"resuelta_por": string | null,"telefono": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cita_en"?: string | null,"comentario"?: string,"creada_en"?: string,"estado"?: Database["public"]['Enums']["estado_cita"],"franja": string,"id"?: string,"motivo": string,"paciente_id": string,"respuesta"?: string,"resuelta_en"?: string | null,"resuelta_por"?: string | null,"telefono": string
                  }
                  Update: {
                    "cita_en"?: string | null,"comentario"?: string,"creada_en"?: string,"estado"?: Database["public"]['Enums']["estado_cita"],"franja"?: string,"id"?: string,"motivo"?: string,"paciente_id"?: string,"respuesta"?: string,"resuelta_en"?: string | null,"resuelta_por"?: string | null,"telefono"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "solicitudes_cita_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitudes_cita_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "resumen_pacientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitudes_cita_resuelta_por_fkey"
      columns: ["resuelta_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    }
                  ]
                },"solicitudes_privacidad": {
                  Row: {
                    "creada_en": string,"detalle": string,"estado": Database["public"]['Enums']["estado_solicitud"],"id": string,"paciente_id": string,"respuesta": string | null,"resuelta_en": string | null,"resuelta_por": string | null,"tipo": Database["public"]['Enums']["tipo_solicitud"]
                  }
                  ComputedFields: never
                  Insert: {
                    "creada_en"?: string,"detalle"?: string,"estado"?: Database["public"]['Enums']["estado_solicitud"],"id"?: string,"paciente_id": string,"respuesta"?: string | null,"resuelta_en"?: string | null,"resuelta_por"?: string | null,"tipo": Database["public"]['Enums']["tipo_solicitud"]
                  }
                  Update: {
                    "creada_en"?: string,"detalle"?: string,"estado"?: Database["public"]['Enums']["estado_solicitud"],"id"?: string,"paciente_id"?: string,"respuesta"?: string | null,"resuelta_en"?: string | null,"resuelta_por"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_solicitud"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "solicitudes_privacidad_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitudes_privacidad_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "resumen_pacientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitudes_privacidad_resuelta_por_fkey"
      columns: ["resuelta_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    }
                  ]
                },"tratamientos": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"creado_por": string | null,"estado": Database["public"]['Enums']["estado_tratamiento"],"fecha_fin": string | null,"fecha_inicio": string,"id": string,"indicaciones": string,"paciente_id": string,"pausas": NonNullable<Json>,"titulo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"creado_por"?: string | null,"estado"?: Database["public"]['Enums']["estado_tratamiento"],"fecha_fin"?: string | null,"fecha_inicio"?: string,"id"?: string,"indicaciones"?: string,"paciente_id": string,"pausas"?: NonNullable<Json>,"titulo": string
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"creado_por"?: string | null,"estado"?: Database["public"]['Enums']["estado_tratamiento"],"fecha_fin"?: string | null,"fecha_inicio"?: string,"id"?: string,"indicaciones"?: string,"paciente_id"?: string,"pausas"?: NonNullable<Json>,"titulo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tratamientos_creado_por_fkey"
      columns: ["creado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tratamientos_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tratamientos_paciente_id_fkey"
      columns: ["paciente_id"]
isOneToOne: false
      referencedRelation: "resumen_pacientes"
      referencedColumns: ["id"]
    }
                  ]
                },"videos": {
                  Row: {
                    "actualizado_en": string,"almacen": string,"categoria_id": string | null,"creado_en": string,"descripcion": string,"duracion_s": number | null,"estado": Database["public"]['Enums']["estado_video"],"id": string,"ruta": string,"subido_por": string | null,"tamano_bytes": number,"tipo_mime": string,"titulo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"almacen"?: string,"categoria_id"?: string | null,"creado_en"?: string,"descripcion"?: string,"duracion_s"?: number | null,"estado"?: Database["public"]['Enums']["estado_video"],"id"?: string,"ruta": string,"subido_por"?: string | null,"tamano_bytes": number,"tipo_mime": string,"titulo": string
                  }
                  Update: {
                    "actualizado_en"?: string,"almacen"?: string,"categoria_id"?: string | null,"creado_en"?: string,"descripcion"?: string,"duracion_s"?: number | null,"estado"?: Database["public"]['Enums']["estado_video"],"id"?: string,"ruta"?: string,"subido_por"?: string | null,"tamano_bytes"?: number,"tipo_mime"?: string,"titulo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "videos_categoria_id_fkey"
      columns: ["categoria_id"]
isOneToOne: false
      referencedRelation: "categorias"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "videos_subido_por_fkey"
      columns: ["subido_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "resumen_pacientes": {
                  Row: {
                    "apellidos": string,"bloqueado_en": string | null,"correo": string,"creado_en": string,"id": string,"lo_atiendo": boolean | null,"nombre": string,"numero": string,"tratamientos_activos": number | null,"ultima_actividad": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "apellidos"?: string | null,"bloqueado_en"?: string | null,"correo"?: string | null,"creado_en"?: string | null,"id"?: string | null,"lo_atiendo"?: never,"nombre"?: string | null,"numero"?: string | null,"tratamientos_activos"?: never,"ultima_actividad"?: never
                         }
                        Update: {
                           "apellidos"?: string | null,"bloqueado_en"?: string | null,"correo"?: string | null,"creado_en"?: string | null,"id"?: string | null,"lo_atiendo"?: never,"nombre"?: string | null,"numero"?: string | null,"tratamientos_activos"?: never,"ultima_actividad"?: never
                         }
                        Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "aceptar_invitacion":
{ Args: { "p_token": string }; Returns: Database["public"]['Enums']["rol_personal"]
                           },
"anotar_consulta_ficha":
{ Args: { "p_paciente": string }; Returns: undefined
                           },
"anular_cita":
{ Args: { "p_id": string }; Returns: undefined
                           },
"anular_invitacion":
{ Args: { "p_id": string }; Returns: undefined
                           },
"atender_paciente":
{ Args: { "p_paciente": string }; Returns: undefined
                           },
"buscar_pacientes":
{ Args: { "p_filtro"?: string,"p_limite"?: number,"p_salto"?: number,"p_texto"?: string }; Returns: {
              "apellidos": string,
"bloqueado_en": string | null,
"correo": string,
"creado_en": string,
"id": string,
"lo_atiendo": boolean | null,
"nombre": string,
"numero": string,
"tratamientos_activos": number | null,
"ultima_actividad": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "resumen_pacientes"
        isOneToOne: false
        isSetofReturn: true
      } },
"cambiar_acceso":
{ Args: { "p_activo": boolean,"p_id": string,"p_rol": Database["public"]['Enums']["rol_personal"] }; Returns: undefined
                           },
"cerrar_avisos":
{ Args: { "p_ids": (number)[],"p_tokens_invalidos"?: (string)[] }; Returns: undefined
                           },
"cerrar_cuenta_paciente":
{ Args: { "p_paciente": string }; Returns: string
                           },
"crear_invitacion":
{ Args: { "p_correo": string,"p_rol": Database["public"]['Enums']["rol_personal"] }; Returns: string
                           },
"dejar_de_atender":
{ Args: { "p_paciente": string }; Returns: undefined
                           },
"guardar_tratamiento":
{ Args: { "p": Json }; Returns: string
                           },
"hook_intento_clave":
{ Args: { "event": Json }; Returns: Json
                           },
"hook_intento_mfa":
{ Args: { "event": Json }; Returns: Json
                           },
"listar_invitaciones":
{ Args: Record<PropertyKey, never>; Returns: {
              "caduca_en": string,"correo": string,"creada_en": string,"id": string,"rol": Database["public"]['Enums']["rol_personal"]
            }[]
                           },
"enlace_borrar_video":
{ Args: { "p_ruta": string }; Returns: string | null
                           },
"enlace_subir_video":
{ Args: { "p_id": string }; Returns: string | null
                           },
"enlace_video":
{ Args: { "p_ruta": string }; Returns: string | null
                           },
"mi_inicio":
{ Args: { "p_desde": string }; Returns: Json
                           },
"mi_perfil_personal":
{ Args: Record<PropertyKey, never>; Returns: {
              "apellidos": string,"correo": string,"id": string,"nombre": string,"rol": Database["public"]['Enums']["rol_personal"]
            }[]
                           },
"pertenezco_al_equipo":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"registrar_cuestionario":
{ Args: { "p_contenido": string,"p_marcados": (string)[],"p_paciente"?: string }; Returns: string
                           },
"registrar_dispositivo":
{ Args: { "p_plataforma": string,"p_token": string }; Returns: undefined
                           },
"registrar_realizacion":
{ Args: { "p_ejercicio": string,"p_id": string }; Returns: {
              "completado_en": string,
"ejercicio_id": string,
"fecha": string,
"id": string,
"paciente_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "realizaciones"
        isOneToOne: true
        isSetofReturn: false
      } },
"reiniciar_acceso":
{ Args: { "p_id": string }; Returns: string
                           },
"reservar_avisos":
{ Args: { "p_limite"?: number }; Returns: {
              "id": number,"tipo": Database["public"]['Enums']["tipo_aviso"],"tokens": (string)[]
            }[]
                           },
"resolver_solicitud":
{ Args: { "p_estado": Database["public"]['Enums']["estado_solicitud"],"p_id": string,"p_respuesta": string }; Returns: undefined
                           },
"responder_cita":
{ Args: { "p_confirmar": boolean,"p_cuando"?: string,"p_id": string,"p_respuesta"?: string }; Returns: undefined
                           },
"anadir_persona":
{ Args: { "p_apellidos": string,"p_nombre": string,"p_version": string }; Returns: string
                           },
"dias_completos":
{ Args: { "p_paciente": string }; Returns: number
                           },
"elegir_premio":
{ Args: { "p_paciente": string,"p_premio"?: string,"p_tipo": string }; Returns: undefined
                           },
"cumplimiento_pacientes":
{ Args: { "p_desde": string,"p_ids": string[] }; Returns: {
              "cumplimiento": number | null,"paciente_id": string
            }[]
                           },
"panel_semana":
{ Args: { "p_desde": string }; Returns: Json
                           },
"revocar_sesiones":
{ Args: { "p_id": string }; Returns: undefined
                           },
"seguimiento":
{ Args: { "p_desde": string,"p_paciente"?: string }; Returns: {
              "hechas": Json,"paciente_id": string,"pautas": Json,"planes": Json
            }[]
                           }
          }
          Enums: {
            "estado_cita": "pendiente"|"confirmada"|"descartada"|"anulada","estado_solicitud": "recibida"|"en_curso"|"resuelta"|"denegada","estado_tratamiento": "borrador"|"activo"|"pausado"|"finalizado","estado_video": "pendiente"|"listo"|"rechazado","rol_personal": "administrador"|"profesional","seccion_contenido": "optometria"|"problemas"|"tratamientos"|"cuestionarios"|"blog"|"preguntas"|"equipo"|"instalaciones","tipo_aviso": "tratamiento_nuevo"|"tratamiento_modificado","tipo_consentimiento": "privacidad"|"tratamiento_datos_salud"|"declaracion_titular","tipo_solicitud": "acceso"|"rectificacion"|"supresion"|"limitacion"|"portabilidad"|"oposicion"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "estado_cita": ["pendiente", "confirmada", "descartada", "anulada"],"estado_solicitud": ["recibida", "en_curso", "resuelta", "denegada"],"estado_tratamiento": ["borrador", "activo", "pausado", "finalizado"],"estado_video": ["pendiente", "listo", "rechazado"],"rol_personal": ["administrador", "profesional"],"seccion_contenido": ["optometria", "problemas", "tratamientos", "cuestionarios", "blog", "preguntas", "equipo", "instalaciones"],"tipo_aviso": ["tratamiento_nuevo", "tratamiento_modificado"],"tipo_consentimiento": ["privacidad", "tratamiento_datos_salud", "declaracion_titular"],"tipo_solicitud": ["acceso", "rectificacion", "supresion", "limitacion", "portabilidad", "oposicion"]
          }
        }
} as const

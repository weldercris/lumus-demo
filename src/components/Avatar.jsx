// Foto da pessoa ou, sem foto, a inicial. O nome sempre aparece ao lado, então é só enfeite para leitor de tela
export default function Avatar({ person, size = 40 }) {
  const style = { width: size, height: size, fontSize: size * 0.45 };
  return person?.photo ? <img className="avatar" src={person.photo} alt="" style={style} /> : <span className="avatar" aria-hidden style={style}>{person?.name?.trim()[0]?.toUpperCase() || '?'}</span>;
}

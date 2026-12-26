import java.util.jar.*;
import java.util.*;
import java.security.*;
import java.io.*;
public class Verify {
 public static void main(String[] args) throws Exception {
  try (var jar = new JarFile(args[0],true)) {
   var entries=jar.entries();
   while (entries.hasMoreElements()) {
    var entry=entries.nextElement();
    if(!entry.getName().equals("entry.json")) continue;
    byte[] data=jar.getInputStream(entry).readNBytes(65537);
    if(data.length>65536) throw new SecurityException("entry too large");
    var signers=entry.getCodeSigners();
    if(signers==null || signers.length!=1) throw new SecurityException("unsigned or ambiguous");
    var cert=signers[0].getSignerCertPath().getCertificates().get(0);
    var pin=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded()));
    if(!pin.equals("43238d512c1e5eb2d6569f4a3afbf5523418b82e0a3ed1552770abb9a9c9ccab"))throw new SecurityException("unexpected F-Droid key");
    System.out.write(data);System.out.flush();return;
   }
   throw new SecurityException("no entry");
  }
 }
}
